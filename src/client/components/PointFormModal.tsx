import { useState, type FormEvent } from 'react';
import { Search, X } from 'lucide-react';
import type { CreatePointInput, ServicePointDto } from '../../shared/schemas.js';
import {
  UKRAINE_BOUNDS,
  UKRAINE_REGIONS,
  detectNearestRegion,
} from '../../shared/ukraine.js';
import { searchUkraineAddress, type GeocodedPlace } from '../lib/geocode.js';

interface PointFormModalProps {
  initialCoords?: { lat: number; lng: number; address?: string } | null;
  editingPoint?: ServicePointDto | null;
  onClose: () => void;
  onSubmit: (data: CreatePointInput) => Promise<void>;
}

const EQUIPMENT_CHIPS = [
  'ППК Yavir Hub',
  'Комплект SICH',
  'Ajax Fibra',
  'Оріон NOVA',
  'Пожежне спостерігання 24/7',
  'Відеоспостереження',
  'Тривожна кнопка ГШР',
  'СКУД',
];

export function PointFormModal({
  initialCoords,
  editingPoint,
  onClose,
  onSubmit,
}: PointFormModalProps) {
  const defaultLat = editingPoint?.latitude ?? initialCoords?.lat ?? 49.5895;
  const defaultLng = editingPoint?.longitude ?? initialCoords?.lng ?? 34.5512;
  const detectedRegion =
    editingPoint?.region ?? detectNearestRegion(defaultLat, defaultLng);

  const [title, setTitle] = useState(editingPoint?.title ?? '');
  const [region, setRegion] = useState(detectedRegion);
  const [address, setAddress] = useState(
    editingPoint?.address ?? initialCoords?.address ?? '',
  );
  const [latitude, setLatitude] = useState(String(defaultLat));
  const [longitude, setLongitude] = useState(String(defaultLng));
  const [description, setDescription] = useState(editingPoint?.description ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [geoLoading, setGeoLoading] = useState(false);
  const [geoSuggestions, setGeoSuggestions] = useState<GeocodedPlace[]>([]);

  async function handleLookupAddress() {
    const query = address.trim() || title.trim();
    if (query.length < 2) return;
    setGeoLoading(true);
    try {
      const results = await searchUkraineAddress(query);
      setGeoSuggestions(results);
      if (results.length === 1) {
        applyPlace(results[0]!);
      } else if (results.length === 0) {
        setError('За цією адресою координат в Україні не знайдено');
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

    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    if (
      Number.isNaN(latNum) ||
      Number.isNaN(lngNum) ||
      latNum < UKRAINE_BOUNDS.minLat ||
      latNum > UKRAINE_BOUNDS.maxLat ||
      lngNum < UKRAINE_BOUNDS.minLng ||
      lngNum > UKRAINE_BOUNDS.maxLng
    ) {
      setError('Координати виходять за межі карти України');
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        title: title.trim(),
        region,
        address: address.trim(),
        latitude: latNum,
        longitude: lngNum,
        description: description.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося зберегти об’єкт');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[2000] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl bg-white border border-[#dcdcd6] p-6 shadow-[0_24px_64px_rgba(17,17,17,0.18)] max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 mb-5">
          <div>
            <h2 className="text-base font-semibold text-[#111111]">
              {editingPoint ? 'Редагування паспорта об’єкта' : 'Новий об’єкт охорони'}
            </h2>
            <p className="text-xs text-[#666666] mt-0.5">
              Об’єкт одразу з’явиться на спільній карті всіх підрозділів «Явір-2000»
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#666666] hover:text-[#111111] hover:bg-[#f2f2ef] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-2xl border border-[#fecdca] bg-[#fef3f2] px-3.5 py-2.5 text-xs text-[#b42318]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#333432] mb-1">
              Назва об’єкта / пультовий номер *
            </label>
            <input
              type="text"
              required
              minLength={2}
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Напр.: Логістичний склад «Полтава-Південь» — №218"
              className="w-full rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3.5 py-2 text-sm text-[#111111] placeholder:text-[#999994] focus:outline-none transition"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#333432] mb-1">
              Адреса (можна знайти координати автоматично)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Полтава, вул. Соборності, 46"
                className="flex-1 rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3.5 py-2 text-sm text-[#111111] placeholder:text-[#999994] focus:outline-none transition"
              />
              <button
                type="button"
                onClick={() => void handleLookupAddress()}
                disabled={geoLoading}
                className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-[#f2f2ef] hover:bg-[#e5e5e0] px-3 py-2 text-xs font-medium text-[#111111] transition cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                {geoLoading ? 'Пошук...' : 'Знайти на карті'}
              </button>
            </div>

            {geoSuggestions.length > 1 && (
              <div className="mt-1.5 rounded-xl border border-[#dcdcd6] bg-[#fafaf8] divide-y divide-[#ecece7] overflow-hidden">
                {geoSuggestions.map((s, idx) => (
                  <button
                    key={`${s.lat}-${s.lng}-${idx}`}
                    type="button"
                    onClick={() => applyPlace(s)}
                    className="w-full text-left px-3 py-2 hover:bg-white text-xs transition cursor-pointer"
                  >
                    <div className="font-medium text-[#111111]">{s.shortAddress}</div>
                    <div className="text-[11px] text-[#767773] truncate">{s.displayName}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-[#333432] mb-1">
                Область *
              </label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-2.5 py-2 text-xs font-medium text-[#111111] focus:outline-none"
              >
                {UKRAINE_REGIONS.map((reg) => (
                  <option key={reg} value={reg}>
                    {reg}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#333432] mb-1">
                Широта (Lat) *
              </label>
              <input
                type="number"
                step="any"
                required
                value={latitude}
                onChange={(e) => {
                  setLatitude(e.target.value);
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
              <label className="block text-xs font-medium text-[#333432] mb-1">
                Довгота (Lng) *
              </label>
              <input
                type="number"
                step="any"
                required
                value={longitude}
                onChange={(e) => {
                  setLongitude(e.target.value);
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

          <div>
            <label className="block text-xs font-medium text-[#333432] mb-1.5">
              Встановлені системи та обладнання
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {EQUIPMENT_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => appendEquipmentChip(chip)}
                  className="rounded-full bg-[#f3f3f0] hover:bg-[#fdd746] text-[11px] font-medium text-[#333432] hover:text-[#111111] px-2.5 py-1 transition cursor-pointer"
                >
                  + {chip}
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Тип ППК, кількість шлейфів/камер, резервне живлення, відповідальна особа..."
              className="w-full rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3.5 py-2 text-xs text-[#111111] placeholder:text-[#999994] focus:outline-none resize-none transition"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-4 py-2 text-xs font-medium text-[#5e5f5c] hover:text-[#111111] hover:bg-[#f2f2ef] transition cursor-pointer"
            >
              Скасувати
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-[#fdd746] hover:bg-[#f4ca25] disabled:opacity-50 px-5 py-2 text-xs font-semibold text-[#111111] transition cursor-pointer"
            >
              {saving
                ? 'Збереження...'
                : editingPoint
                  ? 'Зберегти зміни'
                  : 'Додати об’єкт на карту'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
