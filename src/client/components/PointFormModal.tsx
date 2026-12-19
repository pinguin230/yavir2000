import { useState, type FormEvent } from 'react';
import { X, MapPin } from 'lucide-react';
import type { CreatePointInput, ServicePointDto } from '../../shared/schemas.js';
import {
  UKRAINE_BOUNDS,
  UKRAINE_REGIONS,
  detectNearestRegion,
} from '../../shared/ukraine.js';

interface PointFormModalProps {
  initialCoords?: { lat: number; lng: number } | null;
  editingPoint?: ServicePointDto | null;
  onClose: () => void;
  onSubmit: (data: CreatePointInput) => Promise<void>;
}

export function PointFormModal({
  initialCoords,
  editingPoint,
  onClose,
  onSubmit,
}: PointFormModalProps) {
  const defaultLat = editingPoint?.latitude ?? initialCoords?.lat ?? 50.4501;
  const defaultLng = editingPoint?.longitude ?? initialCoords?.lng ?? 30.5234;
  const detectedRegion =
    editingPoint?.region ?? detectNearestRegion(defaultLat, defaultLng);

  const [title, setTitle] = useState(editingPoint?.title ?? '');
  const [region, setRegion] = useState(detectedRegion);
  const [address, setAddress] = useState(editingPoint?.address ?? '');
  const [latitude, setLatitude] = useState(String(defaultLat));
  const [longitude, setLongitude] = useState(String(defaultLng));
  const [description, setDescription] = useState(editingPoint?.description ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setError('Координати мають бути в межах території України');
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
      setError(err instanceof Error ? err.message : 'Помилка збереження об’єкта');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[2000] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                {editingPoint ? 'Редагувати об’єкт охорони' : 'Новий об’єкт на карті України'}
              </h2>
              <p className="text-xs text-slate-400">
                Дані одразу стануть доступні всім співробітникам компанії
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Назва об’єкта охорони *
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Напр.: Склад «Нова Логістика» — Пост №2"
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Область України *
              </label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              >
                {UKRAINE_REGIONS.map((reg) => (
                  <option key={reg} value={reg}>
                    {reg}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Адреса / орієнтир
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="вул. Промислова, 14"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Широта (Lat) *
              </label>
              <input
                type="number"
                step="any"
                required
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Довгота (Lng) *
              </label>
              <input
                type="number"
                step="any"
                required
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Обладнання та технічний опис об’єкта
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Тип ППК (Ajax / Оріон), кількість камер, СКУД, особливості доступу..."
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 resize-none"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 hover:bg-slate-800 px-4 py-2 text-xs font-medium text-slate-300 cursor-pointer"
            >
              Скасувати
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              {saving ? 'Збереження...' : editingPoint ? 'Зберегти зміни' : 'Додати на карту'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
