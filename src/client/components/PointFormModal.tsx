import { useEffect, useState, type FormEvent } from 'react';
import { Search, UserCheck, X } from 'lucide-react';
import type {
  AuthorizedUserDto,
  CreatePointInput,
  ServicePointDto,
} from '../../shared/schemas.js';
import {
  DEFAULT_REGION_COORDS,
  DEFAULT_UKRAINE_REGION,
  UKRAINE_BOUNDS,
  UKRAINE_REGIONS,
  UKRAINE_REGION_CENTERS,
  detectNearestRegion,
} from '../../shared/ukraine.js';
import { reverseGeocode, searchUkraineAddress, type GeocodedPlace } from '../lib/geocode.js';
import { NamedListPicker } from './NamedListPicker.js';

interface PointFormModalProps {
  token: string;
  canEditLists: boolean;
  initialCoords?: { lat: number; lng: number; address?: string } | null;
  editingPoint?: ServicePointDto | null;
  colleagues: AuthorizedUserDto[];
  currentUserEmail: string | null;
  onClose: () => void;
  onSubmit: (data: CreatePointInput) => Promise<void>;
}

export function PointFormModal({
  token,
  canEditLists,
  initialCoords,
  editingPoint,
  colleagues,
  currentUserEmail,
  onClose,
  onSubmit,
}: PointFormModalProps) {
  const hasExplicitCoords = Boolean(editingPoint || initialCoords);
  const defaultLat = editingPoint?.latitude ?? initialCoords?.lat ?? DEFAULT_REGION_COORDS.lat;
  const defaultLng = editingPoint?.longitude ?? initialCoords?.lng ?? DEFAULT_REGION_COORDS.lng;
  const detectedRegion =
    editingPoint?.region ??
    (initialCoords ? detectNearestRegion(defaultLat, defaultLng) : DEFAULT_UKRAINE_REGION);

  const [title, setTitle] = useState(editingPoint?.title ?? '');
  const [region, setRegion] = useState(detectedRegion);
  const [address, setAddress] = useState(
    editingPoint?.address ?? initialCoords?.address ?? '',
  );
  const [latitude, setLatitude] = useState(String(defaultLat));
  const [longitude, setLongitude] = useState(String(defaultLng));
  const [coordsTouchedManually, setCoordsTouchedManually] = useState(hasExplicitCoords);
  const [showManualCoords, setShowManualCoords] = useState(false);
  const [description, setDescription] = useState(editingPoint?.description ?? '');
  const [assignedEmail, setAssignedEmail] = useState<string>(
    editingPoint ? (editingPoint.assignedToEmail ?? '') : (currentUserEmail ?? ''),
  );
  const [categoryIds, setCategoryIds] = useState<number[]>(editingPoint?.categoryIds ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [geoLoading, setGeoLoading] = useState(false);
  const [geoSuggestions, setGeoSuggestions] = useState<GeocodedPlace[]>([]);

  // A map click gives only coordinates: look the address up, without overwriting what was typed meanwhile.
  const [addressLookup, setAddressLookup] = useState(false);
  useEffect(() => {
    if (editingPoint || !initialCoords || initialCoords.address) return;
    let cancelled = false;
    setAddressLookup(true);
    reverseGeocode(initialCoords.lat, initialCoords.lng)
      .then((place) => {
        if (cancelled || !place) return;
        setAddress((typed) => typed || place.address);
        setRegion((current) => (current === detectedRegion ? place.region : current));
      })
      .catch(() => {
        // the field stays empty and can be filled by hand
      })
      .finally(() => {
        if (!cancelled) setAddressLookup(false);
      });
    return () => {
      cancelled = true;
    };
  }, [editingPoint, initialCoords, detectedRegion]);

  function handleRegionSelect(nextRegion: string) {
    setRegion(nextRegion);
    if (!coordsTouchedManually) {
      const center = UKRAINE_REGION_CENTERS.find((r) => r.name === nextRegion);
      if (center) {
        setLatitude(String(center.lat));
        setLongitude(String(center.lng));
      }
    }
  }

  async function handleLookupAddress() {
    const query = [address.trim(), region !== 'м. Київ' ? `${region} область` : 'Київ']
      .filter(Boolean)
      .join(', ');
    if (address.trim().length < 2 && title.trim().length < 2) return;
    setGeoLoading(true);
    try {
      const results = await searchUkraineAddress(address.trim() || query);
      setGeoSuggestions(results);
      if (results.length === 1) {
        applyPlace(results[0]!);
      } else if (results.length === 0) {
        setError('Точну адресу не знайдено — об’єкт буде прив’язано до центру обраної області або вкажіть координати вручну');
      }
    } finally {
      setGeoLoading(false);
    }
  }

  function applyPlace(place: GeocodedPlace) {
    setAddress(place.shortAddress);
    setRegion(place.region);
    setLatitude(String(place.lat));
    setLongitude(String(place.lng));
    setCoordsTouchedManually(true);
    setGeoSuggestions([]);
    setError(null);
  }

  function appendEquipmentChip(chip: string) {
    setDescription((prev) => {
      if (prev.includes(chip)) return prev;
      return prev.trim() ? `${prev.trim()}, ${chip}` : chip;
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      let latNum = Number(latitude);
      let lngNum = Number(longitude);
      let finalRegion = region;

      // Якщо додаємо з таблиці за адресою без кліку по карті — автоматично пробуємо знайти точні координати вулиці!
      if (!coordsTouchedManually && address.trim().length >= 3) {
        try {
          const query = `${address.trim()}, ${region === 'м. Київ' ? 'Київ' : region}`;
          const matches = await searchUkraineAddress(query);
          if (matches[0]) {
            latNum = matches[0].lat;
            lngNum = matches[0].lng;
            finalRegion = matches[0].region;
          }
        } catch {
          // fallback to selected region center coordinates
        }
      }

      if (
        Number.isNaN(latNum) ||
        Number.isNaN(lngNum) ||
        latNum < UKRAINE_BOUNDS.minLat ||
        latNum > UKRAINE_BOUNDS.maxLat ||
        lngNum < UKRAINE_BOUNDS.minLng ||
        lngNum > UKRAINE_BOUNDS.maxLng
      ) {
        setError('Координати виходять за межі карти України');
        setSaving(false);
        return;
      }

      const chosenColleague = colleagues.find((c) => c.email === assignedEmail);

      await onSubmit({
        title: title.trim(),
        region: finalRegion,
        address: address.trim(),
        latitude: latNum,
        longitude: lngNum,
        description: description.trim(),
        categoryIds,
        assignedToEmail: assignedEmail ? assignedEmail : null,
        assignedToName: chosenColleague
          ? chosenColleague.displayName
          : assignedEmail
            ? assignedEmail
            : null,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося зберегти об’єкт');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[2000] bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-white border border-[#dcdcd6] p-5 sm:p-6 shadow-[0_24px_64px_rgba(17,17,17,0.18)] max-h-[92dvh] overflow-y-auto">
        <div className="w-10 h-1 rounded-full bg-[#dcdcd6] mx-auto mb-3 sm:hidden" />

        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-[#111111]">
              {editingPoint ? 'Редагування паспорта об’єкта' : 'Новий об’єкт охорони'}
            </h2>
            <p className="text-xs text-[#666666] mt-0.5">
              Достатньо вказати назву, область та адресу — координати визначаться автоматично
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-[#666666] hover:text-[#111111] hover:bg-[#f2f2ef] cursor-pointer touch-manipulation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-2xl border border-[#fecdca] bg-[#fef3f2] px-3.5 py-2.5 text-xs text-[#b42318]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[#333432] mb-1">
              Назва об’єкта / пультовий номер *
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Напр.: Склад «Львів-Захід» — №218"
              className="w-full rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3.5 py-2.5 text-base sm:text-sm text-[#111111] placeholder:text-[#999994] focus:outline-none transition"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-[#333432] mb-1">
                Область України *
              </label>
              <select
                value={region}
                onChange={(e) => handleRegionSelect(e.target.value)}
                className="w-full rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3 py-2.5 text-base sm:text-xs font-medium text-[#111111] focus:outline-none"
              >
                {UKRAINE_REGIONS.map((reg) => (
                  <option key={reg} value={reg}>
                    {reg}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#333432] mb-1 flex items-center gap-1">
                <UserCheck className="w-3.5 h-3.5 text-[#5e5f5c]" />
                Відповідальний інженер
              </label>
              <select
                value={assignedEmail}
                onChange={(e) => setAssignedEmail(e.target.value)}
                className="w-full rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3 py-2.5 text-base sm:text-xs font-medium text-[#111111] focus:outline-none"
              >
                <option value="">— Не закріплено —</option>
                {colleagues.map((c) => (
                  <option key={c.id} value={c.email}>
                    {c.displayName.split('—')[0]?.trim()}
                    {c.email === currentUserEmail ? ' (Ви)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#333432] mb-1">
              Адреса об’єкта
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  if (!editingPoint && !initialCoords) {
                    setCoordsTouchedManually(false);
                  }
                }}
                placeholder={addressLookup ? 'Визначаю адресу за картою…' : 'м. Львів, вул. Городоцька, 355'}
                className="flex-1 min-w-0 rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3.5 py-2.5 text-base sm:text-sm text-[#111111] placeholder:text-[#999994] focus:outline-none transition"
              />
              <button
                type="button"
                onClick={() => void handleLookupAddress()}
                disabled={geoLoading}
                className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-[#f2f2ef] hover:bg-[#e5e5e0] px-3 py-2.5 text-xs font-medium text-[#111111] transition cursor-pointer touch-manipulation"
              >
                <Search className="w-3.5 h-3.5" />
                {geoLoading ? '...' : 'Перевірити'}
              </button>
            </div>

            {geoSuggestions.length > 1 && (
              <div className="mt-1.5 rounded-xl border border-[#dcdcd6] bg-[#fafaf8] divide-y divide-[#ecece7] overflow-hidden">
                {geoSuggestions.map((s, idx) => (
                  <button
                    key={`${s.lat}-${s.lng}-${idx}`}
                    type="button"
                    onClick={() => applyPlace(s)}
                    className="w-full text-left px-3 py-2.5 hover:bg-white text-xs transition cursor-pointer touch-manipulation"
                  >
                    <div className="font-medium text-[#111111]">{s.shortAddress}</div>
                    <div className="text-[11px] text-[#767773] truncate">{s.displayName}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Toggleable exact coordinates (clean & unobtrusive when adding from Table!) */}
          <div>
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowManualCoords((v) => !v)}
                className="text-[11px] font-medium text-[#5e5f5c] hover:text-[#111111] underline underline-offset-2 cursor-pointer"
              >
                {showManualCoords
                  ? 'Сховати точні координати'
                  : `Координати: ${Number(latitude).toFixed(4)}, ${Number(longitude).toFixed(4)} (змінити вручну)`}
              </button>
              {coordsTouchedManually && (
                <span className="text-[10px] text-[#15803d] font-medium">
                  ✓ Точні координати задано
                </span>
              )}
            </div>

            {showManualCoords && (
              <div className="grid grid-cols-2 gap-2.5 mt-2">
                <div>
                  <label className="block text-[11px] font-medium text-[#4a4b48] mb-1">
                    Широта (Lat)
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={latitude}
                    onChange={(e) => {
                      setLatitude(e.target.value);
                      setCoordsTouchedManually(true);
                      const la = Number(e.target.value);
                      const ln = Number(longitude);
                      if (!Number.isNaN(la) && !Number.isNaN(ln)) {
                        setRegion(detectNearestRegion(la, ln));
                      }
                    }}
                    className="w-full rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3 py-2 text-xs font-mono-num text-[#111111] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#4a4b48] mb-1">
                    Довгота (Lng)
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={longitude}
                    onChange={(e) => {
                      setLongitude(e.target.value);
                      setCoordsTouchedManually(true);
                      const la = Number(latitude);
                      const ln = Number(e.target.value);
                      if (!Number.isNaN(la) && !Number.isNaN(ln)) {
                        setRegion(detectNearestRegion(la, ln));
                      }
                    }}
                    className="w-full rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3 py-2 text-xs font-mono-num text-[#111111] focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div>
            <span className="block text-xs font-medium text-[#333432] mb-1.5">Категорії</span>
            <NamedListPicker
              token={token}
              list="categories"
              canEdit={canEditLists}
              selectedIds={categoryIds}
              onPick={(item) =>
                setCategoryIds((ids) =>
                  ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id],
                )
              }
              onRemoved={(removed) => setCategoryIds((ids) => ids.filter((id) => id !== removed))}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#333432] mb-1.5">
              Обладнання та системи безпеки
            </label>
            <NamedListPicker
              token={token}
              list="equipment"
              canEdit={canEditLists}
              onPick={(item) => appendEquipmentChip(item.name)}
            />
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Тип ППК, кількість шлейфів/камер, резервне живлення..."
              className="w-full rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3.5 py-2 text-base sm:text-xs text-[#111111] placeholder:text-[#999994] focus:outline-none resize-none transition"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 pb-[env(safe-area-inset-bottom)]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-4 py-2.5 text-xs font-medium text-[#5e5f5c] hover:text-[#111111] hover:bg-[#f2f2ef] transition cursor-pointer touch-manipulation"
            >
              Скасувати
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-[#fdd746] hover:bg-[#f4ca25] disabled:opacity-50 px-5 py-2.5 text-xs font-semibold text-[#111111] transition cursor-pointer touch-manipulation"
            >
              {saving
                ? 'Збереження...'
                : editingPoint
                  ? 'Зберегти зміни'
                  : 'Зберегти об’єкт'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
