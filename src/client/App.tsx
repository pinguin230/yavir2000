import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  LogOut,
  MapPin,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Users,
  X,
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
  formatDateUk,
  formatServiceMonth,
  getCurrentYearMonth,
  getPointStateForMonth,
  shiftYearMonth,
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

  // Workspace layout & filters
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState<string | 'all'>(getCurrentYearMonth());
  const [selectedRegion, setSelectedRegion] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PointMonthState>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Modals & placement
  const [isPlacingPoint, setIsPlacingPoint] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{
    lat: number;
    lng: number;
    address?: string;
  } | null>(null);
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
    }, 3200);
  }, []);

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
        if (!cancelled) setSession(null);
      }
    }

    void bootstrap(token);
    return () => {
      cancelled = true;
    };
  }, [token, loadPoints]);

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

  // Global keyboard shortcuts: `/` focuses search, `Escape` cancels placement/modals/drawer
  useEffect(() => {
    function onKeyDown(e: globalThis.KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (e.key === '/' && !isTyping) {
        e.preventDefault();
        setSidebarOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 20);
      } else if (e.key === 'Escape') {
        if (isPlacingPoint) setIsPlacingPoint(false);
        else if (showCreateModal || editingPoint) {
          setShowCreateModal(false);
          setEditingPoint(null);
          setPickedCoords(null);
        } else if (showAccessModal) setShowAccessModal(false);
        else if (selectedPointId) setSelectedPointId(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPlacingPoint, showCreateModal, editingPoint, showAccessModal, selectedPointId]);

  const regionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of points) {
      counts.set(p.region, (counts.get(p.region) ?? 0) + 1);
    }
    return counts;
  }, [points]);

  // Stats scoped to region + search so filter tabs show exact live numbers
  const regionAndSearchPoints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return points.filter((p) => {
      if (selectedRegion !== 'all' && p.region !== selectedRegion) return false;
      if (q) {
        const hay = `${p.title} ${p.region} ${p.address} ${p.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [points, selectedRegion, searchQuery]);

  const monthStats = useMemo(() => {
    let completed = 0;
    let planned = 0;
    let none = 0;
    for (const p of regionAndSearchPoints) {
      const s = getPointStateForMonth(p, selectedMonth);
      if (s === 'completed') completed++;
      else if (s === 'planned') planned++;
      else none++;
    }
    const total = regionAndSearchPoints.length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, planned, none, pct };
  }, [regionAndSearchPoints, selectedMonth]);

  const filteredPoints = useMemo(() => {
    if (statusFilter === 'all') return regionAndSearchPoints;
    return regionAndSearchPoints.filter(
      (p) => getPointStateForMonth(p, selectedMonth) === statusFilter,
    );
  }, [regionAndSearchPoints, statusFilter, selectedMonth]);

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
          zoom: 13,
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
    (lat: number, lng: number, prefillAddress?: string) => {
      if (
        lat < UKRAINE_BOUNDS.minLat ||
        lat > UKRAINE_BOUNDS.maxLat ||
        lng < UKRAINE_BOUNDS.minLng ||
        lng > UKRAINE_BOUNDS.maxLng
      ) {
        showToast('Оберіть координати в межах території України');
        return;
      }
      setPickedCoords({ lat, lng, address: prefillAddress });
      setIsPlacingPoint(false);
      setShowCreateModal(true);
    },
    [showToast],
  );

  async function handleInlineQuickComplete(e: React.MouseEvent, point: ServicePointDto) {
    e.stopPropagation();
    if (!token) return;
    const activeYm = selectedMonth === 'all' ? getCurrentYearMonth() : selectedMonth;
    const plannedEvt = point.events.find(
      (ev) => ev.serviceMonth === activeYm && ev.status === 'planned',
    );
    if (plannedEvt) {
      await api.updateEvent(token, plannedEvt.id, { status: 'completed' });
    } else {
      await api.createEvent(token, point.id, {
        title: `Планове ТО (${formatServiceMonth(activeYm)})`,
        serviceMonth: activeYm,
        scheduledDate: new Date().toISOString().slice(0, 10),
        status: 'completed',
        notes: '',
      });
    }
    await loadPoints(token);
    showToast(`ТО виконано: ${point.title}`);
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f6f6f4] flex items-center justify-center text-sm text-[#666666]">
        Завантаження робочого простору «Явір-2000»...
      </div>
    );
  }

  if (!token || !session) {
    return <LoginScreen />;
  }

  if (!session.hasAccess) {
    return <AccessDeniedScreen email={session.email} />;
  }

  const currentYm = getCurrentYearMonth();

  return (
    <div className="h-screen flex flex-col bg-[#f6f6f4] text-[#111111] overflow-hidden">
      {/* Yavir-2000 Top Command Bar */}
      <header className="h-14 border-b border-[#e3e3df] bg-white px-4 flex items-center justify-between gap-3 shrink-0 z-30">
        {/* Left: Brand & Sidebar Toggle */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? 'Сховати реєстр об’єктів' : 'Показати реєстр об’єктів'}
            className="p-1.5 rounded-lg text-[#5e5f5c] hover:text-[#111111] hover:bg-[#f2f2ef] transition cursor-pointer hidden sm:inline-flex"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-4 h-4" />
            ) : (
              <PanelLeftOpen className="w-4 h-4" />
            )}
          </button>

          <div className="flex items-center gap-3">
            <img
              src="/brand/yavir-logo-dark.png"
              alt="YAVIR-2000"
              className="h-5 w-auto object-contain"
            />
            <div className="hidden md:block h-4 w-[1px] bg-[#dcdcd6]" />
            <div className="hidden md:flex items-center gap-2">
              <span className="text-xs font-medium text-[#4a4b48]">
                Карта обслуговування об’єктів
              </span>
              <span
                title={
                  liveConnected
                    ? 'Зміни синхронізуються між усіма співробітниками наживо'
                    : 'Перепідключення до каналу синхронізації...'
                }
                className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f4f1] px-2 py-0.5 text-[11px] text-[#5e5f5c]"
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    liveConnected ? 'bg-[#15803d]' : 'bg-[#b45309]'
                  }`}
                />
                {liveConnected ? 'Наживо' : 'З’єднання'}
              </span>
            </div>
          </div>
        </div>

        {/* Center: Tactile Month Stepper & Completion Meter */}
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-full bg-[#f4f4f1] border border-[#e3e3df] p-0.5">
            <button
              type="button"
              onClick={() =>
                setSelectedMonth((prev) =>
                  shiftYearMonth(prev === 'all' ? currentYm : prev, -1),
                )
              }
              title="Попередній місяць"
              className="h-7 w-7 rounded-full hover:bg-white text-[#4a4b48] hover:text-[#111111] flex items-center justify-center transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setSelectedMonth(currentYm)}
              title="Повернутися до поточного місяця"
              className="px-3 text-xs font-semibold text-[#111111] min-w-[118px] text-center cursor-pointer"
            >
              {selectedMonth === 'all' ? 'Усі періоди' : formatServiceMonth(selectedMonth)}
            </button>

            <button
              type="button"
              onClick={() =>
                setSelectedMonth((prev) =>
                  shiftYearMonth(prev === 'all' ? currentYm : prev, 1),
                )
              }
              title="Наступний місяць"
              className="h-7 w-7 rounded-full hover:bg-white text-[#4a4b48] hover:text-[#111111] flex items-center justify-center transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSelectedMonth((prev) => (prev === 'all' ? currentYm : 'all'))}
            className={`hidden lg:inline-flex rounded-full px-2.5 py-1 text-[11px] font-medium border transition cursor-pointer ${
              selectedMonth === 'all'
                ? 'bg-[#131515] text-white border-[#131515]'
                : 'bg-white text-[#5e5f5c] border-[#e3e3df] hover:border-[#111111] hover:text-[#111111]'
            }`}
          >
            Весь журнал
          </button>

          {/* Progress pill */}
          <div className="hidden xl:flex items-center gap-2.5 rounded-full bg-[#f8f8f6] border border-[#e3e3df] px-3 py-1">
            <span className="text-[11px] font-medium text-[#4a4b48] font-mono-num">
              {monthStats.completed}/{monthStats.total} ТО
            </span>
            <div className="w-16 h-1.5 rounded-full bg-[#e3e3df] overflow-hidden">
              <div
                style={{ width: `${monthStats.pct}%` }}
                className="h-full bg-[#15803d] transition-all duration-300"
              />
            </div>
          </div>
        </div>

        {/* Right: Primary Yavir Actions & Account */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPlacingPoint((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              isPlacingPoint
                ? 'bg-[#131515] text-[#fdd746]'
                : 'bg-[#fdd746] hover:bg-[#f4ca25] text-[#111111]'
            }`}
          >
            {isPlacingPoint ? <Crosshair className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{isPlacingPoint ? 'Оберіть місце...' : 'Новий об’єкт'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAccessModal(true)}
            title="Керування доступом співробітників"
            className="inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-[#f4f4f1] border border-[#dcdcd6] px-3 py-1.5 text-xs font-medium text-[#111111] transition cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[#4a4b48]" />
            <span className="hidden sm:inline">Доступ</span>
          </button>

          <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-[#e3e3df]">
            <div className="text-right">
              <div className="text-xs font-medium text-[#111111] leading-tight max-w-[150px] truncate">
                {session.displayName}
              </div>
              <div className="text-[10px] text-[#767773] leading-tight max-w-[150px] truncate">
                {session.email}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void signOutCurrentUser()}
            title="Вийти з акаунта"
            className="p-1.5 rounded-full hover:bg-[#f2f2ef] text-[#666666] hover:text-[#111111] transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Collapsible Object Registry */}
        {sidebarOpen && (
          <aside className="w-[340px] shrink-0 border-r border-[#e3e3df] bg-white hidden sm:flex flex-col overflow-hidden z-20">
            {/* Search & Region Filter */}
            <div className="p-3.5 border-b border-[#ecece8] space-y-2.5">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-[#8a8b87] absolute left-3 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Пошук об’єкта, адреси, ППК..."
                  className="w-full rounded-xl bg-[#f6f6f4] border border-transparent focus:bg-white focus:border-[#111111] pl-8 pr-10 py-2 text-xs text-[#111111] placeholder:text-[#8a8b87] focus:outline-none transition"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 text-[#8a8b87] hover:text-[#111111] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <kbd className="absolute right-2.5 rounded border border-[#dcdcd6] bg-white px-1.5 py-0.2 text-[10px] text-[#8a8b87] font-mono-num pointer-events-none">
                    /
                  </kbd>
                )}
              </div>

              <select
                value={selectedRegion}
                onChange={(e) => handleRegionChange(e.target.value)}
                className="w-full rounded-xl bg-[#f6f6f4] hover:bg-[#efefe9] border border-transparent focus:bg-white focus:border-[#111111] px-3 py-1.5 text-xs font-medium text-[#111111] focus:outline-none transition cursor-pointer"
              >
                <option value="all">Усі області України ({points.length})</option>
                {UKRAINE_REGIONS.map((reg) => {
                  const cnt = regionCounts.get(reg) ?? 0;
                  return (
                    <option key={reg} value={reg}>
                      {reg} {cnt > 0 ? `(${cnt})` : ''}
                    </option>
                  );
                })}
              </select>

              {/* Status Filter Tabs with Live Counts */}
              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#f4f4f1] text-[11px]">
                {(
                  [
                    { id: 'all', label: 'Усі', count: monthStats.total },
                    { id: 'planned', label: 'План', count: monthStats.planned },
                    { id: 'completed', label: 'Готово', count: monthStats.completed },
                    { id: 'none', label: 'Без ТО', count: monthStats.none },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`rounded-lg py-1 px-1 font-medium transition flex items-center justify-center gap-1 cursor-pointer ${
                      statusFilter === tab.id
                        ? 'bg-white text-[#111111] shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                        : 'text-[#666666] hover:text-[#111111]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="text-[10px] text-[#8a8b87] font-mono-num">{tab.count}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Scannable Object Registry */}
            <div className="flex-1 overflow-y-auto divide-y divide-[#f0f0ec]">
              {filteredPoints.length === 0 ? (
                <div className="py-12 px-6 text-center">
                  <p className="text-xs font-medium text-[#4a4b48] mb-1">
                    Об’єктів за фільтром немає
                  </p>
                  <p className="text-[11px] text-[#8a8b87]">
                    Змініть місяць або область, або додайте нову точку кліком по карті.
                  </p>
                </div>
              ) : (
                filteredPoints.map((p) => {
                  const state = getPointStateForMonth(p, selectedMonth);
                  const isSelected = p.id === selectedPointId;
                  const monthEvents =
                    selectedMonth === 'all'
                      ? p.events
                      : p.events.filter((e) => e.serviceMonth === selectedMonth);
                  const doneEvt = monthEvents.find((e) => e.status === 'completed');
                  const plannedEvt = monthEvents.find((e) => e.status === 'planned');

                  return (
                    <div
                      key={p.id}
                      onClick={() => handleSelectPoint(p.id)}
                      className={`group relative px-4 py-3 transition cursor-pointer ${
                        isSelected ? 'bg-[#faf9f2]' : 'hover:bg-[#f9f9f7]'
                      }`}
                    >
                      {isSelected && (
                        <span className="absolute left-0 top-0 bottom-0 w-1 bg-[#fdd746]" />
                      )}

                      <div className="flex items-start justify-between gap-2">
                        <div className="text-[13px] font-semibold text-[#111111] leading-snug">
                          {p.title}
                        </div>
                        <span
                          className={`shrink-0 mt-1 w-2.5 h-2.5 rounded-full ${
                            state === 'completed'
                              ? 'bg-[#15803d]'
                              : state === 'planned'
                                ? 'bg-[#fdd746] border border-[#111111]'
                                : 'bg-[#262726]'
                          }`}
                        />
                      </div>

                      <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[#666666]">
                        <MapPin className="w-3 h-3 text-[#999994] shrink-0" />
                        <span className="truncate">
                          {p.region}
                          {p.address ? ` · ${p.address}` : ''}
                        </span>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="min-w-0 text-[11px]">
                          {state === 'completed' && doneEvt ? (
                            <span className="text-[#15803d] font-medium truncate block">
                              ✓ {doneEvt.performedByName ?? doneEvt.performedByEmail}
                            </span>
                          ) : state === 'planned' && plannedEvt ? (
                            <span className="text-[#8a6d00] font-medium truncate block">
                              План: {formatDateUk(plannedEvt.scheduledDate)}
                            </span>
                          ) : (
                            <span className="text-[#8a8b87]">Без записів за місяць</span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {p.comments.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-[#767773] font-mono-num">
                              <MessageSquare className="w-3 h-3" />
                              {p.comments.length}
                            </span>
                          )}

                          {state !== 'completed' && (
                            <button
                              type="button"
                              onClick={(e) => void handleInlineQuickComplete(e, p)}
                              title="Відмітити ТО виконаним в 1 клік"
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 inline-flex items-center gap-1 rounded-full bg-[#131515] hover:bg-black text-white px-2 py-0.5 text-[10px] font-medium transition cursor-pointer"
                            >
                              <Check className="w-2.5 h-2.5 text-[#fdd746]" />
                              ТО
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {/* Center Map Canvas */}
        <main className="flex-1 relative">
          {toastMessage && (
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-[1100] rounded-full bg-[#131515] text-white px-4 py-2 text-xs font-medium shadow-xl flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#fdd746]" />
              <span>{toastMessage}</span>
            </div>
          )}

          <UkraineMap
            points={filteredPoints}
            selectedPointId={selectedPointId}
            selectedMonth={selectedMonth}
            isPlacingPoint={isPlacingPoint}
            focusTarget={focusTarget}
            onSelectPoint={handleSelectPoint}
            onMapPickCoordinates={handleMapPickCoordinates}
            onCancelPlacing={() => setIsPlacingPoint(false)}
            onNotify={showToast}
          />
        </main>

        {/* Right Object Passport Drawer */}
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
              showToast('Об’єкт видалено з карти');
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
            onNotify={showToast}
          />
        )}
      </div>

      {/* Create / Edit Object Modal */}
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
              showToast('Паспорт об’єкта оновлено');
            } else {
              const created = await api.createPoint(token, input);
              await loadPoints(token);
              setSelectedPointId(created.id);
              showToast('Об’єкт додано на спільну карту «Явір-2000»');
            }
          }}
        />
      )}

      {/* Employee Email Access Modal */}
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
