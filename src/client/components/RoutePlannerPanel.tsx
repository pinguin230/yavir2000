import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  LocateFixed,
  Navigation,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { RouteNode } from '../../shared/routing.js';
import {
  buildGoogleMapsMultiStopUrl,
  formatDurationUk,
  type ComputedRoadRoute,
} from '../lib/route-engine.js';

interface RoutePlannerPanelProps {
  stops: RouteNode[];
  computedRoute: ComputedRoadRoute | null;
  calculating: boolean;
  roundTrip: boolean;
  gpsActive: boolean;
  gpsLoading: boolean;
  myPendingCount: number;
  filteredPendingCount: number;
  districtOptions: { id: number; name: string; count: number }[];
  onFillDistrict: (districtId: number) => void;
  onToggleRoundTrip: () => void;
  onToggleGpsOrigin: () => void;
  onOptimizeOrder: () => void;
  onMoveStop: (index: number, direction: -1 | 1) => void;
  onRemoveStop: (id: string) => void;
  onClearRoute: () => void;
  onFillMyPending: () => void;
  onFillFilteredPending: () => void;
  onFocusStop: (node: RouteNode) => void;
  onFitRouteBounds: () => void;
  onClose?: () => void;
}

export function RoutePlannerPanel({
  stops,
  computedRoute,
  calculating,
  roundTrip,
  gpsActive,
  gpsLoading,
  myPendingCount,
  filteredPendingCount,
  districtOptions,
  onFillDistrict,
  onToggleRoundTrip,
  onToggleGpsOrigin,
  onOptimizeOrder,
  onMoveStop,
  onRemoveStop,
  onClearRoute,
  onFillMyPending,
  onFillFilteredPending,
  onFocusStop,
  onFitRouteBounds,
  onClose,
}: RoutePlannerPanelProps) {
  const externalUrl = buildGoogleMapsMultiStopUrl(stops, roundTrip);

  return (
    <div className="flex flex-col h-full bg-white overflow-hidden">
      {/* Header */}
      <div className="px-4 pt-3.5 pb-3 border-b border-[#ecece8] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-8 w-8 rounded-full bg-[#131515] text-[#fdd746] flex items-center justify-center shrink-0">
            <Navigation className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#111111] truncate">
              Маршрут обслуговування
            </h2>
            <p className="text-[11px] text-[#767773] truncate">
              Оптимальний об’їзд об’єктів на нашій карті
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {stops.length > 0 && (
            <button
              type="button"
              onClick={onClearRoute}
              title="Очистити маршрут"
              className="p-2 rounded-full text-[#767773] hover:text-[#b42318] hover:bg-[#fef3f2] transition cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-[#767773] hover:text-[#111111] hover:bg-[#f2f2ef] transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Controls & Quick Presets */}
      <div className="p-3.5 border-b border-[#ecece8] bg-[#fafaf8] space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={gpsLoading}
            onClick={onToggleGpsOrigin}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium border transition cursor-pointer touch-manipulation ${
              gpsActive
                ? 'bg-[#131515] text-[#fdd746] border-[#131515]'
                : 'bg-white text-[#111111] border-[#dcdcd6] hover:border-[#111111]'
            }`}
          >
            <LocateFixed className="w-3.5 h-3.5" />
            {gpsLoading ? 'Пошук GPS...' : gpsActive ? 'Старт: Моя GPS' : 'Старт від моєї GPS'}
          </button>

          <button
            type="button"
            onClick={onToggleRoundTrip}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium border transition cursor-pointer touch-manipulation ${
              roundTrip
                ? 'bg-[#fef7d6] text-[#111111] border-[#111111]'
                : 'bg-white text-[#5e5f5c] border-[#dcdcd6] hover:border-[#111111]'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Кільцевий
          </button>
        </div>

        {/* Smart Auto-fill Buttons */}
        <div className="grid grid-cols-1 gap-1.5">
          <select
            aria-label="Маршрут по району"
            value=""
            onChange={(e) => onFillDistrict(Number(e.target.value))}
            className="w-full rounded-xl bg-[#131515] text-white px-3 py-2.5 text-xs font-semibold cursor-pointer touch-manipulation focus:outline-none"
          >
            <option value="" disabled>
              Маршрут по району: оберіть район…
            </option>
            {districtOptions.map((d) => (
              <option key={d.id} value={d.id} disabled={d.count === 0} className="bg-white text-[#111111]">
                {d.name} ({d.count})
              </option>
            ))}
          </select>
          {myPendingCount > 0 && (
            <button
              type="button"
              onClick={onFillMyPending}
              className="w-full text-left rounded-xl bg-white hover:bg-[#fef7d6]/60 border border-[#dcdcd6] hover:border-[#111111] px-3 py-2 text-xs font-medium text-[#111111] transition flex items-center justify-between cursor-pointer touch-manipulation"
            >
              <span>Зібрати мої невиконані об’єкти за місяць</span>
              <span className="rounded-full bg-[#fdd746] px-2 py-0.5 text-[11px] font-semibold font-mono-num">
                {myPendingCount}
              </span>
            </button>
          )}
          {filteredPendingCount > 0 && (
            <button
              type="button"
              onClick={onFillFilteredPending}
              className="w-full text-left rounded-xl bg-white hover:bg-[#f4f4f1] border border-[#dcdcd6] px-3 py-2 text-xs font-medium text-[#333432] transition flex items-center justify-between cursor-pointer touch-manipulation"
            >
              <span>Додати всі заплановані за поточним фільтром</span>
              <span className="rounded-full bg-[#f0f0ed] px-2 py-0.5 text-[11px] font-semibold font-mono-num">
                {filteredPendingCount}
              </span>
            </button>
          )}
        </div>

        {stops.length >= 3 && (
          <button
            type="button"
            onClick={onOptimizeOrder}
            className="w-full rounded-full bg-[#fdd746] hover:bg-[#f4ca25] text-[#111111] font-semibold text-xs py-2.5 px-4 flex items-center justify-center gap-1.5 transition shadow-xs cursor-pointer touch-manipulation"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Оптимізувати порядок об’їзду ({stops.length} точок)
          </button>
        )}
      </div>

      {/* Route Metrics Summary */}
      {stops.length >= 2 && (
        <div className="px-4 py-3 bg-[#131515] text-white flex items-center justify-between gap-3">
          <div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-base font-bold text-[#fdd746] font-mono-num">
                {calculating
                  ? '...'
                  : computedRoute
                    ? `${computedRoute.totalDistanceKm} км`
                    : '—'}
              </span>
              <span className="text-xs font-medium text-white/90 font-mono-num">
                {calculating
                  ? 'Прокладання по дорогах...'
                  : computedRoute
                    ? `~ ${formatDurationUk(computedRoute.totalDurationMin)}`
                    : ''}
              </span>
            </div>
            <div className="text-[10px] text-[#a6a7a3] mt-0.5">
              {computedRoute?.source === 'osrm-road'
                ? 'Автомобільний маршрут по дорогах України'
                : 'Орієнтовна дорожня дистанція'}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onFitRouteBounds}
              className="rounded-full bg-white/15 hover:bg-white/25 text-white px-2.5 py-1.5 text-[11px] font-medium transition cursor-pointer"
            >
              На карті
            </button>
            {externalUrl && (
              <a
                href={externalUrl}
                target="_blank"
                rel="noreferrer"
                title="Експортувати готовий маршрут у Google Навігатор"
                className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 text-[#dcdcd6] px-2.5 py-1.5 text-[11px] transition"
              >
                GPS
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Stops Sequence */}
      <div className="flex-1 overflow-y-auto p-3.5">
        {stops.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#dcdcd6] py-10 px-5 text-center">
            <p className="text-xs font-semibold text-[#333432] mb-1">
              У маршруті ще немає зупинок
            </p>
            <p className="text-[11px] text-[#767773] leading-relaxed">
              Натискайте кнопку <strong>«+ У маршрут»</strong> на об’єктах карти або скористайтеся швидким збором запланованих точок вище.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {stops.map((stop, idx) => {
              const legAfter = computedRoute?.legs[idx];
              const isFixedGps = Boolean(stop.isOrigin);

              return (
                <div key={stop.id}>
                  <div
                    onClick={() => onFocusStop(stop)}
                    className="rounded-2xl border border-[#e3e3df] hover:border-[#111111] bg-white p-2.5 flex items-center gap-2.5 transition cursor-pointer"
                  >
                    <div
                      className={`h-7 w-7 rounded-full text-xs font-bold font-mono-num flex items-center justify-center shrink-0 ${
                        idx === 0
                          ? 'bg-[#fdd746] text-[#111111] border border-[#111111]'
                          : 'bg-[#131515] text-white'
                      }`}
                    >
                      {isFixedGps ? 'GPS' : idx + 1}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#111111] truncate">
                        {stop.label}
                      </div>
                      {stop.sublabel && (
                        <div className="text-[11px] text-[#767773] truncate">{stop.sublabel}</div>
                      )}
                    </div>

                    <div
                      className="flex items-center gap-0.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!isFixedGps && (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0 || (idx === 1 && Boolean(stops[0]?.isOrigin))}
                            onClick={() => onMoveStop(idx, -1)}
                            title="Підняти вище"
                            className="p-1.5 rounded-lg text-[#666666] hover:text-[#111111] hover:bg-[#f2f2ef] disabled:opacity-25 cursor-pointer touch-manipulation"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === stops.length - 1}
                            onClick={() => onMoveStop(idx, 1)}
                            title="Опустити нижче"
                            className="p-1.5 rounded-lg text-[#666666] hover:text-[#111111] hover:bg-[#f2f2ef] disabled:opacity-25 cursor-pointer touch-manipulation"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveStop(stop.id)}
                        title="Прибрати з маршруту"
                        className="p-1.5 rounded-lg text-[#8a8b87] hover:text-[#b42318] hover:bg-[#fef3f2] cursor-pointer touch-manipulation"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {legAfter && (
                    <div className="pl-5 py-1 flex items-center gap-2 text-[11px] text-[#666666] font-mono-num">
                      <span className="h-3.5 w-[2px] bg-[#dcdcd6] inline-block ml-0.5" />
                      <span>
                        {legAfter.distanceKm} км · {formatDurationUk(legAfter.durationMin)}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
