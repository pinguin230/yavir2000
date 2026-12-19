import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Shield,
  Plus,
  Users,
  LogOut,
  Search,
  Radio,
  CheckCircle2,
  Clock,
  MapPin,
  Crosshair,
} from 'lucide-react';
import type {
  AuthSessionDto,
  CreateEventInput,
  CreatePointInput,
  ServiceEventDto,
  ServicePointDto,
  ServiceStatus,
} from '../shared/schemas.js';
import {
  UKRAINE_BOUNDS,
  UKRAINE_CENTER,
  UKRAINE_REGIONS,
  UKRAINE_REGION_CENTERS,
} from '../shared/ukraine.js';
import { api, connectRealtimeStream } from './lib/api.js';
import {
  completeFirebaseMagicLinkIfPresent,
  signOutCurrentUser,
  subscribeToAuthToken,
} from './lib/firebase.js';
import {
  buildRecentMonthsOptions,
  formatServiceMonth,
  getCurrentYearMonth,
  getPointStateForMonth,
  type PointMonthState,
} from './lib/months.js';
import { LoginScreen } from './components/LoginScreen.js';
import { AccessDeniedScreen } from './components/AccessDeniedScreen.js';
import { UkraineMap } from './components/UkraineMap.js';
import { PointDetailsPanel } from './components/PointDetailsPanel.js';
import { PointFormModal } from './components/PointFormModal.js';
import { AccessModal } from './components/AccessModal.js';

export function App() {
  const [token, setToken] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<AuthSessionDto | null>(null);
  const [points, setPoints] = useState<ServicePointDto[]>([]);
  const [liveConnected, setLiveConnected] = useState(false);

  // Filters & Selection
  const [selectedMonth, setSelectedMonth] = useState<string | 'all'>(getCurrentYearMonth());
  const [selectedRegion, setSelectedRegion] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PointMonthState>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);

  // Modals & Map Placement Mode
  const [isPlacingPoint, setIsPlacingPoint] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingPoint, setEditingPoint] = useState<ServicePointDto | null>(null);
  const [showAccessModal, setShowAccessModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    seq: number;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  // Complete Firebase Email Magic Link if opened from email, then subscribe to token
  useEffect(() => {
    void completeFirebaseMagicLinkIfPresent().catch(() => {});
    const unsub = subscribeToAuthToken((nextToken) => {
      setToken(nextToken);
      setAuthReady(true);
      if (!nextToken) {
        setSession(null);
        setPoints([]);
      }
    });
    return unsub;
  }, []);

  const loadPoints = useCallback(async (activeToken: string) => {
    const list = await api.listPoints(activeToken);
    setPoints(list);
  }, []);

  // Verify access & load initial map data
  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    async function bootstrap(activeToken: string) {
      try {
        const me = await api.getMe(activeToken);
        if (cancelled) return;
        setSession(me);
        if (me.hasAccess) {
          await loadPoints(activeToken);
        }
      } catch {
        if (!cancelled) {
          setSession(null);
        }
      }
    }

    void bootstrap(token);
    return () => {
      cancelled = true;
    };
  }, [token, loadPoints]);

  // Connect live SSE stream so all users see changes of each other immediately
  useEffect(() => {
    if (!token || !session?.hasAccess) return;

    const disconnect = connectRealtimeStream(token, {
      onConnectionChange: (connected) => setLiveConnected(connected),
      onEvent: (evt) => {
        if (evt.type !== 'connected') {
          void loadPoints(token);
        }
      },
    });

    return () => {
      setLiveConnected(false);
      disconnect();
    };
  }, [token, session?.hasAccess, loadPoints]);

  const monthOptions = useMemo(() => {
    const set = new Set<string>(buildRecentMonthsOptions());
    for (const p of points) {
      for (const e of p.events) {
        set.add(e.serviceMonth);
      }
    }
    return Array.from(set).sort().reverse();
  }, [points]);

  const filteredPoints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return points.filter((p) => {
      if (selectedRegion !== 'all' && p.region !== selectedRegion) return false;
      const state = getPointStateForMonth(p, selectedMonth);
      if (statusFilter !== 'all' && state !== statusFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.region} ${p.address} ${p.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [points, selectedRegion, selectedMonth, statusFilter, searchQuery]);

  const monthStats = useMemo(() => {
    let completed = 0;
    let planned = 0;
    let none = 0;
    for (const p of points) {
      const s = getPointStateForMonth(p, selectedMonth);
      if (s === 'completed') completed++;
      else if (s === 'planned') planned++;
      else none++;
    }
    return { total: points.length, completed, planned, none };
  }, [points, selectedMonth]);

  const selectedPoint = useMemo(
    () => points.find((p) => p.id === selectedPointId) ?? null,
    [points, selectedPointId],
  );

  const handleSelectPoint = useCallback(
    (pointId: string) => {
      setSelectedPointId(pointId);
      const found = points.find((p) => p.id === pointId);
      if (found) {
        setFocusTarget((prev) => ({
          lat: found.latitude,
          lng: found.longitude,
          zoom: 12,
          seq: (prev?.seq ?? 0) + 1,
        }));
      }
    },
    [points],
  );

  const handleRegionChange = (regionName: string) => {
    setSelectedRegion(regionName);
    if (regionName === 'all') {
      setFocusTarget((prev) => ({
        lat: UKRAINE_CENTER.lat,
        lng: UKRAINE_CENTER.lng,
        zoom: UKRAINE_CENTER.zoom,
        seq: (prev?.seq ?? 0) + 1,
      }));
    } else {
      const center = UKRAINE_REGION_CENTERS.find((r) => r.name === regionName);
      if (center) {
        setFocusTarget((prev) => ({
          lat: center.lat,
          lng: center.lng,
          zoom: regionName === 'м. Київ' ? 11 : 8,
          seq: (prev?.seq ?? 0) + 1,
        }));
      }
    }
  };

  const handleMapPickCoordinates = useCallback(
    (lat: number, lng: number) => {
      if (
        lat < UKRAINE_BOUNDS.minLat ||
        lat > UKRAINE_BOUNDS.maxLat ||
        lng < UKRAINE_BOUNDS.minLng ||
        lng > UKRAINE_BOUNDS.maxLng
      ) {
        showToast('Оберіть точку в межах території України');
        return;
      }
      setPickedCoords({ lat, lng });
      setIsPlacingPoint(false);
      setShowCreateModal(true);
    },
    [showToast],
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-sm text-slate-400">
        Завантаження карти компанії...
      </div>
    );
  }

  if (!token || !session) {
    return <LoginScreen />;
  }

  if (!session.hasAccess) {
    return <AccessDeniedScreen email={session.email} />;
  }

  return (
    <div className="h-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-slate-900/95 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold text-white">
                Карта об’єктів охоронного підприємства
              </h1>
              <span
                className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border ${
                  liveConnected
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
              >
                <Radio className="w-3 h-3" />
                {liveConnected ? 'Наживо' : 'Підключення...'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {session.displayName} ({session.email})
            </p>
          </div>
        </div>

        {/* Summary Pills & Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden md:flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs">
            <span className="text-slate-400">
              {selectedMonth === 'all' ? 'Усі місяці:' : `${formatServiceMonth(selectedMonth)}:`}
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-400 font-medium ml-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {monthStats.completed} виконано
            </span>
            <span className="text-slate-700">•</span>
            <span className="inline-flex items-center gap-1 text-amber-400 font-medium">
              <Clock className="w-3.5 h-3.5" />
              {monthStats.planned} план
            </span>
            <span className="text-slate-700">•</span>
            <span className="text-slate-400">всього {monthStats.total}</span>
          </div>

          <button
            type="button"
            onClick={() => setIsPlacingPoint((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition cursor-pointer ${
              isPlacingPoint
                ? 'bg-amber-500 text-slate-950'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {isPlacingPoint ? <Crosshair className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {isPlacingPoint ? 'Клікніть на карту...' : 'Додати точку на карті'}
          </button>

          <button
            type="button"
            onClick={() => setShowAccessModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 hover:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition cursor-pointer"
          >
            <Users className="w-4 h-4 text-emerald-400" />
            Доступ
          </button>

          <button
            type="button"
            onClick={() => void signOutCurrentUser()}
            title="Вийти з облікового запису"
            className="p-2 rounded-xl border border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Sidebar: Filters & Object List */}
        <aside className="w-80 shrink-0 border-r border-slate-800 bg-slate-900/90 hidden sm:flex flex-col overflow-hidden">
          <div className="p-3 border-b border-slate-800 space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Пошук об’єкта або адреси..."
                className="w-full rounded-xl bg-slate-950 border border-slate-800 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-medium text-slate-400 mb-1">
                  Місяць обслуговування
                </label>
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="all">Усі місяці</option>
                  {monthOptions.map((ym) => (
                    <option key={ym} value={ym}>
                      {formatServiceMonth(ym)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-medium text-slate-400 mb-1">
                  Область України
                </label>
                <select
                  value={selectedRegion}
                  onChange={(e) => handleRegionChange(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="all">Вся Україна</option>
                  {UKRAINE_REGIONS.map((reg) => (
                    <option key={reg} value={reg}>
                      {reg}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px]">
              {(
                [
                  { id: 'all', label: 'Усі' },
                  { id: 'completed', label: 'Виконані' },
                  { id: 'planned', label: 'У плані' },
                  { id: 'none', label: 'Без ТО' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`flex-1 py-1 rounded-md font-medium transition cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Object List */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {filteredPoints.length === 0 ? (
              <div className="text-xs text-slate-500 text-center py-8 px-4">
                За обраними фільтрами об’єктів не знайдено.
              </div>
            ) : (
              filteredPoints.map((p) => {
                const state = getPointStateForMonth(p, selectedMonth);
                const isSelected = p.id === selectedPointId;
                const monthEvents =
                  selectedMonth === 'all'
                    ? p.events
                    : p.events.filter((e) => e.serviceMonth === selectedMonth);
                const latestDone = monthEvents.find((e) => e.status === 'completed');

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectPoint(p.id)}
                    className={`w-full text-left rounded-xl border p-3 transition cursor-pointer ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-500/10'
                        : 'border-slate-800/90 bg-slate-950/60 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <span className="text-xs font-semibold text-white leading-snug">
                        {p.title}
                      </span>
                      <span
                        className={`shrink-0 h-2.5 w-2.5 rounded-full mt-1 ${
                          state === 'completed'
                            ? 'bg-emerald-400'
                            : state === 'planned'
                              ? 'bg-amber-400'
                              : 'bg-sky-400'
                        }`}
                      />
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-slate-400 mb-1.5">
                      <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                      <span className="truncate">
                        {p.region}
                        {p.address ? ` • ${p.address}` : ''}
                      </span>
                    </div>
                    <div className="text-[11px]">
                      {state === 'completed' && latestDone ? (
                        <span className="text-emerald-300">
                          ✓ ТО виконано ({latestDone.performedByName ?? latestDone.performedByEmail})
                        </span>
                      ) : state === 'planned' ? (
                        <span className="text-amber-300">
                          ⏳ Заплановано ТО ({monthEvents.length})
                        </span>
                      ) : (
                        <span className="text-slate-500">
                          Немає записів за обраний період • Коментарів: {p.comments.length}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Center Map */}
        <main className="flex-1 relative">
          {isPlacingPoint && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[1000] rounded-xl bg-amber-500 text-slate-950 px-4 py-2 text-xs font-semibold shadow-xl flex items-center gap-3">
              <span>Клікніть у потрібну точку на карті України, щоб додати об’єкт</span>
              <button
                type="button"
                onClick={() => setIsPlacingPoint(false)}
                className="underline font-bold cursor-pointer"
              >
                Скасувати
              </button>
            </div>
          )}

          {toastMessage && (
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-[1000] rounded-xl border border-slate-700 bg-slate-900/95 text-white px-4 py-2 text-xs shadow-xl">
              {toastMessage}
            </div>
          )}

          {/* Legend */}
          <div className="absolute bottom-4 left-4 z-[900] rounded-xl border border-slate-800 bg-slate-900/90 backdrop-blur-xs px-3 py-2 text-[11px] text-slate-300 space-y-1 pointer-events-none">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 inline-block" />
              <span>Обслуговано в обраному місяці</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400 inline-block" />
              <span>Заплановано обслуговування</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400 inline-block" />
              <span>Без робіт за обраний місяць</span>
            </div>
          </div>

          <UkraineMap
            points={filteredPoints}
            selectedPointId={selectedPointId}
            selectedMonth={selectedMonth}
            isPlacingPoint={isPlacingPoint}
            focusTarget={focusTarget}
            onSelectPoint={handleSelectPoint}
            onMapPickCoordinates={handleMapPickCoordinates}
          />
        </main>

        {/* Right Details Panel */}
        {selectedPoint && (
          <PointDetailsPanel
            point={selectedPoint}
            selectedMonth={selectedMonth}
            onClose={() => setSelectedPointId(null)}
            onEditPoint={(pt) => setEditingPoint(pt)}
            onDeletePoint={async (pointId) => {
              await api.deletePoint(token, pointId);
              setSelectedPointId(null);
              await loadPoints(token);
              showToast('Об’єкт видалено');
            }}
            onCreateEvent={async (pointId: string, input: CreateEventInput) => {
              await api.createEvent(token, pointId, input);
              await loadPoints(token);
              showToast('Запис обслуговування збережено');
            }}
            onToggleEventStatus={async (
              event: ServiceEventDto,
              nextStatus: ServiceStatus,
              notes?: string,
            ) => {
              await api.updateEvent(token, event.id, {
                status: nextStatus,
                ...(notes !== undefined ? { notes } : {}),
              });
              await loadPoints(token);
            }}
            onDeleteEvent={async (eventId) => {
              await api.deleteEvent(token, eventId);
              await loadPoints(token);
            }}
            onAddComment={async (pointId, content) => {
              await api.addComment(token, pointId, content);
              await loadPoints(token);
            }}
            onDeleteComment={async (commentId) => {
              await api.deleteComment(token, commentId);
              await loadPoints(token);
            }}
          />
        )}
      </div>

      {/* Create / Edit Point Modal */}
      {(showCreateModal || editingPoint) && (
        <PointFormModal
          initialCoords={pickedCoords}
          editingPoint={editingPoint}
          onClose={() => {
            setShowCreateModal(false);
            setEditingPoint(null);
            setPickedCoords(null);
          }}
          onSubmit={async (input: CreatePointInput) => {
            if (editingPoint) {
              await api.updatePoint(token, editingPoint.id, input);
              await loadPoints(token);
              showToast('Дані об’єкта оновлено');
            } else {
              const created = await api.createPoint(token, input);
              await loadPoints(token);
              setSelectedPointId(created.id);
              showToast('Новий об’єкт додано на спільну карту');
            }
          }}
        />
      )}

      {/* Team Email Access Management Modal */}
      {showAccessModal && (
        <AccessModal
          token={token}
          currentUserRole={session.role}
          currentUserEmail={session.email}
          onClose={() => setShowAccessModal(false)}
        />
      )}
    </div>
  );
}
