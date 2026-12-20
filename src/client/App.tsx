import { districtCenter, districtOf, isCityDistrict, isInLviv, LVIV_CENTER, type District } from './lib/districts.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Undo2,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  List,
  LogOut,
  Map as MapIcon,
  MapPin,
  Maximize2,
  MessageSquare,
  Minimize2,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Table2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  AuthorizedUserDto,
  AuthSessionDto,
  CreateEventInput,
  CreatePointInput,
  ServiceEventDto,
  ServicePointDto,
  ServiceStatus,
  ListItemDto,
} from '../shared/schemas.js';
import { assigneeNames, isAssignedTo } from '../shared/schemas.js';
import { optimizeRouteStops, type RouteNode } from '../shared/routing.js';
import {
  UKRAINE_BOUNDS,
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
  isQuickMark,
  shiftYearMonth,
  matchesStatus,
  type StatusFilter,
} from './lib/months.js';
import { calculateRoadRoute, type ComputedRoadRoute } from './lib/route-engine.js';
import { LoginScreen } from './components/LoginScreen.js';
import { AccessDeniedScreen } from './components/AccessDeniedScreen.js';
import { UkraineMap } from './components/UkraineMap.js';
import { PointDetailsPanel } from './components/PointDetailsPanel.js';
import { PointFormModal } from './components/PointFormModal.js';
import { AccessModal } from './components/AccessModal.js';
import { StatusBadges, StatusChips } from './components/StatusChips.js';
import { RoutePlannerPanel } from './components/RoutePlannerPanel.js';
import { PointsTablePage } from './components/PointsTablePage.js';

type ActivePage = 'map' | 'table';
type MobileTab = 'map' | 'table' | 'route';
type DesktopLeftMode = 'list' | 'route';

function readPageFromPathname(): ActivePage {
  return window.location.pathname.startsWith('/table') ? 'table' : 'map';
}

function pointToRouteNode(point: ServicePointDto): RouteNode {
  return {
    id: `pt-${point.id}`,
    pointId: point.id,
    label: point.title,
    sublabel: point.address,
    lat: point.latitude,
    lng: point.longitude,
  };
}

export function App() {
  const [token, setToken] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<AuthSessionDto | null>(null);
  const [allPoints, setPoints] = useState<ServicePointDto[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  // the map works with Lviv only; points elsewhere stay in the database
  const points = useMemo(() => allPoints.filter(isInLviv), [allPoints]);
  const districtNames = useMemo(
    () => new Map(points.map((p) => [p.id, districtOf(p, districts)?.name ?? ''])),
    [points, districts],
  );
  const [colleagues, setColleagues] = useState<AuthorizedUserDto[]>([]);
  const [liveConnected, setLiveConnected] = useState(false);

  // Page & Navigation state synced with URL (`/table` vs `/`)
  const initialPage = readPageFromPathname();
  const [activePage, setActivePage] = useState<ActivePage>(initialPage);
  const [mobileTab, setMobileTab] = useState<MobileTab>(initialPage);
  const [desktopLeftMode, setDesktopLeftMode] = useState<DesktopLeftMode>('list');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    const next = !isFullscreen;
    setIsFullscreen(next);

    try {
      if (next) {
        if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
          if (rootEl.requestFullscreen) {
            await rootEl.requestFullscreen();
          } else if (rootEl.webkitRequestFullscreen) {
            await rootEl.webkitRequestFullscreen();
          }
        }
      } else if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      }
    } catch {
      // iOS Safari fallback: immersive app-level fullscreen works regardless
    }
  }, [isFullscreen]);

  useEffect(() => {
    const onNativeFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onNativeFsChange);
    document.addEventListener('webkitfullscreenchange', onNativeFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onNativeFsChange);
      document.removeEventListener('webkitfullscreenchange', onNativeFsChange);
    };
  }, []);

  const navigateToPage = useCallback((page: ActivePage) => {
    const nextPath = page === 'table' ? '/table' : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setActivePage(page);
    setMobileTab(page);
    if (page === 'table') {
      setIsPlacingPoint(false);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const p = readPageFromPathname();
      setActivePage(p);
      setMobileTab(p);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Filters
  const [selectedMonth, setSelectedMonth] = useState<string | 'all'>(getCurrentYearMonth());
  const [selectedDistrict, setSelectedDistrict] = useState<number | 'all'>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [statuses, setStatuses] = useState<ListItemDto[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Multi-stop Route Planner State
  const [routeStops, setRouteStops] = useState<RouteNode[]>([]);
  const [roundTrip, setRoundTrip] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [computedRoute, setComputedRoute] = useState<ComputedRoadRoute | null>(null);
  const [routeCalculating, setRouteCalculating] = useState(false);
  const [fitRouteSeq, setFitRouteSeq] = useState(0);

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
        setColleagues([]);
      }
    });
    return unsub;
  }, []);

  const loadWorkspaceData = useCallback(async (activeToken: string) => {
    const [pts, users, sts, dsts] = await Promise.all([
      api.listPoints(activeToken),
      api.listAuthorizedUsers(activeToken),
      api.listItems(activeToken, 'statuses'),
      api.listItems(activeToken, 'districts'),
    ]);
    setDistricts(dsts);
    setSelectedDistrict((current) =>
      typeof current === 'number' && !dsts.some((d) => d.id === current) ? 'all' : current,
    );
    setStatuses(sts);
    setStatusFilter((current) =>
      typeof current === 'number' && !sts.some((s) => s.id === current) ? 'all' : current,
    );
    setPoints(pts);
    setColleagues(users);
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
          await loadWorkspaceData(activeToken);
        }
      } catch {
        if (!cancelled) setSession(null);
      }
    }

    void bootstrap(token);
    return () => {
      cancelled = true;
    };
  }, [token, loadWorkspaceData]);

  useEffect(() => {
    if (!token || !session?.hasAccess) return;
    const disconnect = connectRealtimeStream(token, {
      onConnectionChange: (connected) => setLiveConnected(connected),
      onEvent: (evt) => {
        if (evt.type !== 'connected') {
          void loadWorkspaceData(token);
        }
      },
    });
    return () => {
      setLiveConnected(false);
      disconnect();
    };
  }, [token, session?.hasAccess, loadWorkspaceData]);

  // Keep route stop titles/coords synchronized if a point was edited or deleted
  useEffect(() => {
    if (points.length === 0) return;
    const byId = new Map(points.map((p) => [p.id, p]));
    setRouteStops((prev) => {
      let changed = false;
      const next: RouteNode[] = [];
      for (const stop of prev) {
        if (stop.isOrigin || !stop.pointId) {
          next.push(stop);
          continue;
        }
        const livePt = byId.get(stop.pointId);
        if (!livePt) {
          changed = true;
          continue;
        }
        if (
          livePt.title !== stop.label ||
          livePt.latitude !== stop.lat ||
          livePt.longitude !== stop.lng
        ) {
          changed = true;
          next.push(pointToRouteNode(livePt));
        } else {
          next.push(stop);
        }
      }
      return changed ? next : prev;
    });
  }, [points]);

  // Recalculate road geometry whenever routeStops or roundTrip changes
  useEffect(() => {
    if (routeStops.length < 2) {
      setComputedRoute(null);
      setRouteCalculating(false);
      return;
    }

    const controller = new AbortController();
    setRouteCalculating(true);

    void calculateRoadRoute(routeStops, {
      roundTrip,
      signal: controller.signal,
    }).then((res) => {
      if (!controller.signal.aborted) {
        setComputedRoute(res);
        setRouteCalculating(false);
      }
    });

    return () => {
      controller.abort();
    };
  }, [routeStops, roundTrip]);

  // Keyboard shortcuts
  useEffect(() => {
    function onKeyDown(e: globalThis.KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (e.key === '/' && !isTyping) {
        e.preventDefault();
        if (activePage === 'map') {
          setSidebarOpen(true);
          setDesktopLeftMode('list');
          setTimeout(() => searchInputRef.current?.focus(), 20);
        }
      } else if (e.key === 'Escape') {
        if (isPlacingPoint) setIsPlacingPoint(false);
        else if (showCreateModal || editingPoint) {
          setShowCreateModal(false);
          setEditingPoint(null);
          setPickedCoords(null);
        } else if (showAccessModal) setShowAccessModal(false);
        else if (selectedPointId) setSelectedPointId(null);
        else if (isFullscreen) setIsFullscreen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activePage,
    isPlacingPoint,
    showCreateModal,
    editingPoint,
    showAccessModal,
    selectedPointId,
    isFullscreen,
  ]);

  const districtCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const name of districtNames.values()) counts.set(name, (counts.get(name) ?? 0) + 1);
    return counts;
  }, [districtNames]);

  const districtOptions = useMemo(
    () => districts.map((d) => ({ ...d, count: districtCounts.get(d.name) ?? 0 })),
    [districts, districtCounts],
  );

  const fillRouteWithDistrict = (districtId: number) =>
    handleFillRouteWithPoints(points.filter((p) => districtOf(p, districts)?.id === districtId));

  const colleagueCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let unassigned = 0;
    for (const p of points) {
      if (p.assignees.length === 0) unassigned++;
      for (const a of p.assignees) counts.set(a.email, (counts.get(a.email) ?? 0) + 1);
    }
    return { byEmail: counts, unassigned };
  }, [points]);

  const scopedPoints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return points.filter((p) => {
      if (selectedDistrict !== 'all' && districtOf(p, districts)?.id !== selectedDistrict) return false;
      if (assigneeFilter === 'mine') {
        if (!session?.email || !isAssignedTo(p, session.email)) return false;
      } else if (assigneeFilter === 'unassigned') {
        if (p.assignees.length > 0) return false;
      } else if (assigneeFilter !== 'all') {
        if (!isAssignedTo(p, assigneeFilter)) return false;
      }
      if (q) {
        const hay =
          `${p.title} ${districtNames.get(p.id)} ${p.address} ${assigneeNames(p.assignees)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [points, selectedDistrict, districts, districtNames, assigneeFilter, session?.email, searchQuery]);

  const monthStats = useMemo(() => {
    let completed = 0;
    let planned = 0;
    let none = 0;
    for (const p of scopedPoints) {
      const s = getPointStateForMonth(p, selectedMonth);
      if (s === 'completed') completed++;
      else if (s === 'planned') planned++;
      else none++;
    }
    const total = scopedPoints.length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, planned, none, pct };
  }, [scopedPoints, selectedMonth]);

  const filteredPoints = useMemo(() => {
    if (statusFilter === 'all') return scopedPoints;
    return scopedPoints.filter(
      (p) => matchesStatus(p, selectedMonth, statusFilter),
    );
  }, [scopedPoints, statusFilter, selectedMonth]);

  const myPendingPoints = useMemo(
    () =>
      points.filter(
        (p) =>
          session?.email &&
          isAssignedTo(p, session.email) &&
          getPointStateForMonth(p, selectedMonth) !== 'completed',
      ),
    [points, session?.email, selectedMonth],
  );

  const filteredPendingPoints = useMemo(
    () =>
      filteredPoints.filter((p) => getPointStateForMonth(p, selectedMonth) === 'planned'),
    [filteredPoints, selectedMonth],
  );

  const selectedPoint = useMemo(
    () => points.find((p) => p.id === selectedPointId) ?? null,
    [points, selectedPointId],
  );

  const routeOrderByPointId = useMemo(() => {
    const map = new Map<string, number>();
    routeStops.forEach((s, idx) => {
      if (s.pointId) map.set(s.pointId, idx + 1);
    });
    return map;
  }, [routeStops]);

  const handleSelectPointOnMap = useCallback(
    (pointId: string) => {
      navigateToPage('map');
      setSelectedPointId(pointId);
      const found = points.find((p) => p.id === pointId);
      if (found) {
        setTimeout(() => {
          setFocusTarget((prev) => ({
            lat: found.latitude,
            lng: found.longitude,
            zoom: 14,
            seq: (prev?.seq ?? 0) + 1,
          }));
        }, 40);
      }
    },
    [points, navigateToPage],
  );

  const handleDistrictChange = (value: string) => {
    const id = value === 'all' ? 'all' : Number(value);
    setSelectedDistrict(id);
    if (activePage !== 'map') return;
    const center =
      id === 'all' ? LVIV_CENTER : districtCenter(districts.find((d) => d.id === id), points);
    setFocusTarget((prev) => ({
      lat: center.lat,
      lng: center.lng,
      // oblast districts are far bigger than city ones
      zoom: id === 'all' ? LVIV_CENTER.zoom : isCityDistrict(districts.find((d) => d.id === id)) ? 13 : 10,
      seq: (prev?.seq ?? 0) + 1,
    }));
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

  // Route Management
  const handleTogglePointInRoute = useCallback(
    (point: ServicePointDto) => {
      setRouteStops((prev) => {
        const exists = prev.some((s) => s.pointId === point.id);
        if (exists) {
          showToast(`Прибрано з маршруту: ${point.title}`);
          return prev.filter((s) => s.pointId !== point.id);
        }
        showToast(`Додано в маршрут (#${prev.length + 1}): ${point.title}`);
        return [...prev, pointToRouteNode(point)];
      });
    },
    [showToast],
  );

  const handleToggleGpsOrigin = () => {
    const hasGps = routeStops.some((s) => s.isOrigin);
    if (hasGps) {
      setRouteStops((prev) => prev.filter((s) => !s.isOrigin));
      return;
    }
    if (!navigator.geolocation) {
      showToast('Геолокація недоступна у браузері');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        const gpsNode: RouteNode = {
          id: 'gps-origin',
          label: 'Моя поточна локація (GPS)',
          sublabel: `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          isOrigin: true,
        };
        setRouteStops((prev) => [gpsNode, ...prev.filter((s) => !s.isOrigin)]);
        setFitRouteSeq((s) => s + 1);
      },
      () => {
        setGpsLoading(false);
        showToast('Дозвольте доступ до GPS (потребує HTTPS або localhost)');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleOptimizeRoute = () => {
    if (routeStops.length < 3) return;
    const { ordered } = optimizeRouteStops(routeStops, { roundTrip });
    setRouteStops(ordered);
    setFitRouteSeq((s) => s + 1);
    showToast('Порядок об’їзду оптимізовано');
  };

  const handleFillRouteWithPoints = (sourcePoints: ServicePointDto[]) => {
    if (sourcePoints.length === 0) return;
    const gpsOrigin = routeStops.find((s) => s.isOrigin);
    const nodes = [
      ...(gpsOrigin ? [gpsOrigin] : []),
      ...sourcePoints.map(pointToRouteNode),
    ];
    const { ordered } =
      nodes.length >= 3 ? optimizeRouteStops(nodes, { roundTrip }) : { ordered: nodes };
    setRouteStops(ordered);
    navigateToPage('map');
    setDesktopLeftMode('route');
    setSidebarOpen(true);
    setTimeout(() => setFitRouteSeq((s) => s + 1), 80);
    showToast(`Оптимальний маршрут побудовано (${sourcePoints.length} об’єктів)`);
  };

  const handleMoveRouteStop = (index: number, direction: -1 | 1) => {
    setRouteStops((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      if (prev[target]?.isOrigin) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item!);
      return copy;
    });
  };

  async function undoCompletion(point: ServicePointDto, ym?: string) {
    if (!token) return;
    const month = ym ?? (selectedMonth === 'all' ? getCurrentYearMonth() : selectedMonth);
    const done = point.events.filter((e) => e.serviceMonth === month && e.status === 'completed');
    if (done.length === 0) return;
    const question = `Зняти позначку «ТО виконано» за ${formatServiceMonth(month)}: «${point.title}»?`;
    if (!window.confirm(question)) return;
    for (const event of done) {
      if (isQuickMark(event)) await api.deleteEvent(token, event.id);
      else await api.updateEvent(token, event.id, { status: 'planned' });
    }
    await loadWorkspaceData(token);
    showToast(`Позначку ТО знято: ${point.title}`);
  }

  async function completeSinglePointMaintenance(point: ServicePointDto) {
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
    await loadWorkspaceData(token);
    showToast(`ТО виконано: ${point.title}`);
  }

  if (!authReady) {
    return (
      <div className="min-h-[100dvh] bg-[#f6f6f4] flex items-center justify-center text-sm text-[#666666]">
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
  const myTotalCount = session.email ? (colleagueCounts.byEmail.get(session.email) ?? 0) : 0;

  return (
    <div className="h-[100dvh] flex flex-col bg-[#f6f6f4] text-[#111111] overflow-hidden">
      {/* Top Bar: hidden in immersive fullscreen mode */}
      {!isFullscreen && (
      <header className="h-13 sm:h-14 border-b border-[#e3e3df] bg-white px-3 sm:px-4 flex items-center justify-between gap-2 shrink-0 z-30">
        {/* Left: Brand & Desktop Page Switcher */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {activePage === 'map' && (
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? 'Сховати бічну панель' : 'Показати бічну панель'}
              className="p-1.5 rounded-lg text-[#5e5f5c] hover:text-[#111111] hover:bg-[#f2f2ef] transition cursor-pointer hidden md:inline-flex"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>
          )}

          <img
            src="/brand/yavir-logo-dark.png"
            alt="YAVIR-2000"
            className="h-4 sm:h-5 w-auto object-contain shrink-0"
          />

          <span
            title={liveConnected ? 'Live-синхронізація активна' : 'Перепідключення...'}
            className={`w-2 h-2 rounded-full shrink-0 ${
              liveConnected ? 'bg-[#15803d]' : 'bg-[#b45309]'
            }`}
          />

          {/* Primary Desktop Page Switcher: Карта vs Таблиця */}
          <div className="hidden md:inline-flex items-center rounded-full bg-[#f2f2ef] p-0.5 ml-1">
            <button
              type="button"
              onClick={() => navigateToPage('map')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                activePage === 'map'
                  ? 'bg-white text-[#111111] shadow-xs'
                  : 'text-[#666666] hover:text-[#111111]'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              Карта
            </button>
            <button
              type="button"
              onClick={() => navigateToPage('table')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                activePage === 'table'
                  ? 'bg-white text-[#111111] shadow-xs'
                  : 'text-[#666666] hover:text-[#111111]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Таблиця ({points.length})
            </button>
          </div>
        </div>

        {/* Center: Tactile Month Stepper + "Мої" Quick Toggle */}
        <div className="flex items-center gap-1.5">
          <div className="inline-flex items-center rounded-full bg-[#f4f4f1] border border-[#e3e3df] p-0.5">
            <button
              type="button"
              onClick={() =>
                setSelectedMonth((prev) =>
                  shiftYearMonth(prev === 'all' ? currentYm : prev, -1),
                )
              }
              className="h-7 w-7 rounded-full hover:bg-white text-[#4a4b48] hover:text-[#111111] flex items-center justify-center transition cursor-pointer touch-manipulation"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() =>
                setSelectedMonth((prev) => (prev === 'all' ? currentYm : 'all'))
              }
              className="px-2 sm:px-3 text-[11px] sm:text-xs font-semibold text-[#111111] min-w-[96px] sm:min-w-[118px] text-center cursor-pointer touch-manipulation"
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
              className="h-7 w-7 rounded-full hover:bg-white text-[#4a4b48] hover:text-[#111111] flex items-center justify-center transition cursor-pointer touch-manipulation"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              setAssigneeFilter((prev) => (prev === 'mine' ? 'all' : 'mine'))
            }
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold border transition cursor-pointer touch-manipulation ${
              assigneeFilter === 'mine'
                ? 'bg-[#131515] text-[#fdd746] border-[#131515]'
                : 'bg-white text-[#333432] border-[#dcdcd6] hover:border-[#111111]'
            }`}
          >
            <span>Мої</span>
            <span className="font-mono-num text-[10px] opacity-80">{myTotalCount}</span>
          </button>
        </div>

        {/* Right: Desktop Actions */}
        <div className="hidden md:flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedPointId(null);
              if (activePage === 'table') {
                setPickedCoords(null);
                setShowCreateModal(true);
              } else {
                setIsPlacingPoint((v) => !v);
              }
            }}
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
            className="inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-[#f4f4f1] border border-[#dcdcd6] px-3 py-1.5 text-xs font-medium text-[#111111] transition cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[#4a4b48]" />
            <span>Команда</span>
          </button>

          <button
            type="button"
            onClick={() => void signOutCurrentUser()}
            title={`Вийти (${session.email})`}
            className="p-1.5 rounded-full hover:bg-[#f2f2ef] text-[#666666] hover:text-[#111111] transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

        <div className="md:hidden flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            title="Повноекранний режим"
            className="p-1.5 rounded-full text-[#4a4b48] hover:text-[#111111] touch-manipulation"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => void signOutCurrentUser()}
            title="Вийти"
            className="p-1.5 rounded-full text-[#666666] hover:text-[#111111] touch-manipulation"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden relative">
        {toastMessage && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[1500] max-w-[90vw] rounded-full bg-[#131515] text-white px-4 py-2 text-xs font-medium shadow-xl flex items-center gap-2 pointer-events-none">
            <span className="w-1.5 h-1.5 rounded-full bg-[#fdd746] shrink-0" />
            <span className="truncate">{toastMessage}</span>
          </div>
        )}

        {/* Table and route sheet cover the map controls, so they need their own exit */}
        {isFullscreen && (activePage === 'table' || mobileTab === 'route') && (
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            title="Вийти з повноекранного режиму"
            className="fixed bottom-4 right-4 z-[1400] h-10 w-10 rounded-full bg-[#131515] text-[#fdd746] shadow-xl flex items-center justify-center cursor-pointer touch-manipulation"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
        )}

        {activePage === 'table' && mobileTab !== 'route' ? (
          /* ================= PAGE 2: TABLE MANAGEMENT VIEW (`/table`) ================= */
          <PointsTablePage
            points={points}
            colleagues={colleagues}
            statuses={statuses}
            currentUserEmail={session.email}
            selectedMonth={selectedMonth}
            districts={districts}
            districtNames={districtNames}
            selectedDistrict={selectedDistrict}
            assigneeFilter={assigneeFilter}
            statusFilter={statusFilter}
            searchQuery={searchQuery}
            selectedPointId={selectedPointId}
            routeOrderByPointId={routeOrderByPointId}
            onSearchChange={setSearchQuery}
            onDistrictChange={setSelectedDistrict}
            onAssigneeFilterChange={setAssigneeFilter}
            onStatusFilterChange={setStatusFilter}
            onOpenCreateModal={() => {
              setPickedCoords(null);
              setShowCreateModal(true);
            }}
            onQuickCreatePoint={async (input) => {
              await api.createPoint(token, input);
              await loadWorkspaceData(token);
              showToast(`Додано: ${input.title}`);
            }}
            onOpenPointDrawer={(pointId) => setSelectedPointId(pointId)}
            onJumpToMapPoint={(pointId) => handleSelectPointOnMap(pointId)}
            onEditPoint={(pt) => setEditingPoint(pt)}
            onDeletePoints={async (ids) => {
              await Promise.all(ids.map((id) => api.deletePoint(token, id)));
              if (selectedPointId && ids.includes(selectedPointId)) {
                setSelectedPointId(null);
              }
              await loadWorkspaceData(token);
              showToast(`Видалено об’єктів: ${ids.length}`);
            }}
            onSetAssignees={async (ids, assignees) => {
              await Promise.all(ids.map((id) => api.updatePoint(token, id, { assignees })));
              await loadWorkspaceData(token);
              showToast(
                assignees.length
                  ? `Закріплено за: ${assigneeNames(assignees)}`
                  : 'Відповідальних знято',
              );
            }}
            onQuickCompleteBulk={async (ids) => {
              const activeYm = selectedMonth === 'all' ? getCurrentYearMonth() : selectedMonth;
              const byId = new Map(points.map((p) => [p.id, p]));
              await Promise.all(
                ids.map(async (id) => {
                  const pt = byId.get(id);
                  if (!pt) return;
                  const planned = pt.events.find(
                    (e) => e.serviceMonth === activeYm && e.status === 'planned',
                  );
                  if (planned) {
                    await api.updateEvent(token, planned.id, { status: 'completed' });
                  } else if (
                    !pt.events.some(
                      (e) => e.serviceMonth === activeYm && e.status === 'completed',
                    )
                  ) {
                    await api.createEvent(token, pt.id, {
                      title: `Планове ТО (${formatServiceMonth(activeYm)})`,
                      serviceMonth: activeYm,
                      scheduledDate: new Date().toISOString().slice(0, 10),
                      status: 'completed',
                      notes: '',
                    });
                  }
                }),
              );
              await loadWorkspaceData(token);
              showToast(`Відмічено ТО для об’єктів: ${ids.length}`);
            }}
            onToggleSingleComplete={completeSinglePointMaintenance}
            onUndoComplete={undoCompletion}
            onToggleInRoute={handleTogglePointInRoute}
            onBuildRouteFromPoints={handleFillRouteWithPoints}
          />
        ) : (
          /* ================= PAGE 1: INTERACTIVE MAP VIEW (`/`) ================= */
          <>
            {/* Desktop Left Panel: Switchable between Об'єкти & Маршрут */}
            {sidebarOpen && !isFullscreen && (
              <aside className="w-[360px] shrink-0 border-r border-[#e3e3df] bg-white hidden md:flex flex-col overflow-hidden z-20">
                <div className="px-3.5 pt-3 pb-1 bg-white">
                  <div className="grid grid-cols-2 p-1 rounded-full bg-[#f2f2ef]">
                    <button
                      type="button"
                      onClick={() => setDesktopLeftMode('list')}
                      className={`rounded-full py-1.5 text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                        desktopLeftMode === 'list'
                          ? 'bg-white text-[#111111] shadow-xs'
                          : 'text-[#666666] hover:text-[#111111]'
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                      Список ({filteredPoints.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDesktopLeftMode('route')}
                      className={`rounded-full py-1.5 text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                        desktopLeftMode === 'route'
                          ? 'bg-white text-[#111111] shadow-xs'
                          : 'text-[#666666] hover:text-[#111111]'
                      }`}
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      Маршрут ({routeStops.length})
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-hidden">
                  {desktopLeftMode === 'list' ? (
                    <div className="flex flex-col h-full bg-white overflow-hidden">
                      <div className="p-3.5 border-b border-[#ecece8] space-y-2.5">
                        <div className="relative flex items-center">
                          <Search className="w-3.5 h-3.5 text-[#8a8b87] absolute left-3 pointer-events-none" />
                          <input
                            ref={searchInputRef}
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Пошук об’єкта, адреси, інженера..."
                            className="w-full rounded-xl bg-[#f6f6f4] border border-transparent focus:bg-white focus:border-[#111111] pl-8 pr-9 py-2 text-xs text-[#111111] placeholder:text-[#8a8b87] focus:outline-none transition"
                          />
                          {searchQuery && (
                            <button
                              type="button"
                              onClick={() => setSearchQuery('')}
                              className="absolute right-2.5 text-[#8a8b87] hover:text-[#111111] cursor-pointer p-0.5"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={selectedDistrict}
                            onChange={(e) => handleDistrictChange(e.target.value)}
                            className="w-full rounded-xl bg-[#f6f6f4] border border-transparent focus:bg-white focus:border-[#111111] px-2.5 py-2 text-xs font-medium text-[#111111] focus:outline-none truncate cursor-pointer"
                          >
                            <option value="all">Усі райони ({points.length})</option>
                            {districts.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name} ({districtCounts.get(d.name) ?? 0})
                              </option>
                            ))}
                          </select>

                          <select
                            value={assigneeFilter}
                            onChange={(e) => setAssigneeFilter(e.target.value)}
                            className="w-full rounded-xl bg-[#f6f6f4] border border-transparent focus:bg-white focus:border-[#111111] px-2.5 py-2 text-xs font-medium text-[#111111] focus:outline-none truncate cursor-pointer"
                          >
                            <option value="all">Усі колеги</option>
                            <option value="mine">Мої об’єкти ({myTotalCount})</option>
                            <option value="unassigned">
                              Не закріплені ({colleagueCounts.unassigned})
                            </option>
                            {colleagues.map((c) => (
                              <option key={c.id} value={c.email}>
                                {c.displayName.split('—')[0]?.trim()} (
                                {colleagueCounts.byEmail.get(c.email) ?? 0})
                              </option>
                            ))}
                          </select>
                        </div>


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
                              className={`rounded-lg py-1.5 px-1 font-medium transition flex items-center justify-center gap-1 cursor-pointer ${
                                statusFilter === tab.id
                                  ? 'bg-white text-[#111111] shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                                  : 'text-[#666666] hover:text-[#111111]'
                              }`}
                            >
                              <span>{tab.label}</span>
                              <span className="text-[10px] text-[#8a8b87] font-mono-num">
                                {tab.count}
                              </span>
                            </button>
                          ))}
                        </div>
                        <StatusChips
                          statuses={statuses}
                          points={scopedPoints}
                          month={selectedMonth}
                          value={statusFilter}
                          onChange={setStatusFilter}
                        />
                      </div>

                      <div className="flex-1 overflow-y-auto divide-y divide-[#f0f0ec]">
                        {filteredPoints.length === 0 ? (
                          <div className="py-12 px-6 text-center">
                            <p className="text-xs font-medium text-[#4a4b48] mb-1">
                              Об’єктів за фільтром немає
                            </p>
                          </div>
                        ) : (
                          filteredPoints.map((p) => {
                            const state = getPointStateForMonth(p, selectedMonth);
                            const isSelected = p.id === selectedPointId;
                            const routeNum = routeOrderByPointId.get(p.id) ?? null;
                            const monthEvents =
                              selectedMonth === 'all'
                                ? p.events
                                : p.events.filter((e) => e.serviceMonth === selectedMonth);
                            const doneEvt = monthEvents.find((e) => e.status === 'completed');
                            const plannedEvt = monthEvents.find((e) => e.status === 'planned');
                            const isMine = Boolean(
                              session.email && isAssignedTo(p, session.email),
                            );

                            return (
                              <div
                                key={p.id}
                                onClick={() => handleSelectPointOnMap(p.id)}
                                className={`relative px-4 py-3.5 transition cursor-pointer ${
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
                                    {districtNames.get(p.id)}
                                    {p.address ? ` · ${p.address}` : ''}
                                  </span>
                                </div>

                                <StatusBadges point={p} month={selectedMonth} statuses={statuses} />

                                <div className="mt-1.5 flex items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium truncate max-w-[210px] ${
                                      isMine
                                        ? 'bg-[#fef7d6] text-[#5e4900]'
                                        : p.assignees.length > 0
                                          ? 'bg-[#f2f2ef] text-[#4a4b48]'
                                          : 'bg-[#f8f8f6] text-[#999994]'
                                    }`}
                                  >
                                    <UserCheck className="w-2.5 h-2.5 shrink-0" />
                                    <span className="truncate">
                                      {p.assignees.length > 0
                                        ? assigneeNames(p.assignees)
                                        : 'Не закріплено'}
                                    </span>
                                  </span>

                                  {p.comments.length > 0 && (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] text-[#767773] font-mono-num">
                                      <MessageSquare className="w-3 h-3" />
                                      {p.comments.length}
                                    </span>
                                  )}
                                </div>

                                <div className="mt-2.5 flex items-center justify-between gap-2">
                                  <div className="min-w-0 text-[11px]">
                                    {state === 'completed' && doneEvt ? (
                                      <span className="text-[#15803d] font-medium truncate block">
                                        ✓{' '}
                                        {doneEvt.performedByName?.split('—')[0]?.trim() ??
                                          doneEvt.performedByEmail}
                                      </span>
                                    ) : state === 'planned' && plannedEvt ? (
                                      <span className="text-[#8a6d00] font-medium truncate block">
                                        План: {formatDateUk(plannedEvt.scheduledDate)}
                                      </span>
                                    ) : (
                                      <span className="text-[#8a8b87]">Без ТО за період</span>
                                    )}
                                  </div>

                                  <div
                                    className="flex items-center gap-1.5 shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleTogglePointInRoute(p)}
                                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                                        routeNum !== null
                                          ? 'bg-[#131515] text-[#fdd746]'
                                          : 'bg-[#f2f2ef] hover:bg-[#e4e4df] text-[#111111]'
                                      }`}
                                    >
                                      <Navigation className="w-2.5 h-2.5" />
                                      {routeNum !== null ? `#${routeNum}` : '+ Маршрут'}
                                    </button>

                                    {state === 'completed' && (
                                      <button
                                        type="button"
                                        onClick={() => void undoCompletion(p)}
                                        title="Зняти позначку «ТО виконано»"
                                        className="inline-flex items-center gap-1 rounded-full border border-[#dcdcd6] hover:border-[#b42318] hover:text-[#b42318] text-[#5e5f5c] px-2.5 py-1 text-[11px] font-medium transition cursor-pointer touch-manipulation"
                                      >
                                        <Undo2 className="w-3 h-3" />
                                        Скасувати
                                      </button>
                                    )}

                                    {state !== 'completed' && (
                                      <button
                                        type="button"
                                        onClick={() => void completeSinglePointMaintenance(p)}
                                        className="inline-flex items-center gap-1 rounded-full bg-[#fdd746] hover:bg-[#f4ca25] text-[#111111] px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer"
                                      >
                                        <Check className="w-3 h-3" />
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
                    </div>
                  ) : (
                    <RoutePlannerPanel
                      stops={routeStops}
                      computedRoute={computedRoute}
                      calculating={routeCalculating}
                      roundTrip={roundTrip}
                      gpsActive={routeStops.some((s) => s.isOrigin)}
                      gpsLoading={gpsLoading}
                      myPendingCount={myPendingPoints.length}
                      filteredPendingCount={filteredPendingPoints.length}
                      onToggleRoundTrip={() => setRoundTrip((v) => !v)}
                      onToggleGpsOrigin={handleToggleGpsOrigin}
                      onOptimizeOrder={handleOptimizeRoute}
                      onMoveStop={handleMoveRouteStop}
                      onRemoveStop={(id) =>
                        setRouteStops((prev) => prev.filter((s) => s.id !== id))
                      }
                      onClearRoute={() => setRouteStops([])}
                      districtOptions={districtOptions}
                      onFillDistrict={fillRouteWithDistrict}
                      onFillMyPending={() => handleFillRouteWithPoints(myPendingPoints)}
                      onFillFilteredPending={() =>
                        handleFillRouteWithPoints(filteredPendingPoints)
                      }
                      onFocusStop={(node) => {
                        if (node.pointId) setSelectedPointId(node.pointId);
                        setFocusTarget((prev) => ({
                          lat: node.lat,
                          lng: node.lng,
                          zoom: 14,
                          seq: (prev?.seq ?? 0) + 1,
                        }));
                      }}
                      onFitRouteBounds={() => setFitRouteSeq((s) => s + 1)}
                    />
                  )}
                </div>
              </aside>
            )}

            {/* Map Canvas */}
            <main className="flex-1 relative">
              {mobileTab === 'map' && !selectedPoint && !isPlacingPoint && (
                <button
                  type="button"
                  onClick={() => setIsPlacingPoint(true)}
                  className="md:hidden absolute bottom-4 left-3.5 z-[960] inline-flex items-center gap-1.5 rounded-full bg-[#fdd746] active:bg-[#f4ca25] text-[#111111] border border-[#111111]/15 shadow-[0_8px_24px_rgba(17,17,17,0.22)] px-4 py-3 text-xs font-bold touch-manipulation"
                >
                  <Plus className="w-4 h-4" />
                  Додати об’єкт
                </button>
              )}

              <UkraineMap
                viewOwner={session.email ?? ''}
                points={filteredPoints}
                allLvivPoints={points}
                districts={districts}
                selectedPointId={selectedPointId}
                selectedMonth={selectedMonth}
                isPlacingPoint={isPlacingPoint}
                routeStops={routeStops}
                computedRoute={computedRoute}
                fitRouteSeq={fitRouteSeq}
                isFullscreen={isFullscreen}
                focusTarget={focusTarget}
                onSelectPoint={handleSelectPointOnMap}
                onMapPickCoordinates={handleMapPickCoordinates}
                onCancelPlacing={() => setIsPlacingPoint(false)}
                onToggleFullscreen={() => void toggleFullscreen()}
                onNotify={showToast}
              />

              {/* Mobile Route Planner Sheet */}
              {mobileTab === 'route' && (
                <div className="md:hidden absolute inset-0 z-[1150] bg-white flex flex-col">
                  <RoutePlannerPanel
                    stops={routeStops}
                    computedRoute={computedRoute}
                    calculating={routeCalculating}
                    roundTrip={roundTrip}
                    gpsActive={routeStops.some((s) => s.isOrigin)}
                    gpsLoading={gpsLoading}
                    myPendingCount={myPendingPoints.length}
                    filteredPendingCount={filteredPendingPoints.length}
                    onToggleRoundTrip={() => setRoundTrip((v) => !v)}
                    onToggleGpsOrigin={handleToggleGpsOrigin}
                    onOptimizeOrder={handleOptimizeRoute}
                    onMoveStop={handleMoveRouteStop}
                    onRemoveStop={(id) =>
                      setRouteStops((prev) => prev.filter((s) => s.id !== id))
                    }
                    onClearRoute={() => setRouteStops([])}
                    districtOptions={districtOptions}
                    onFillDistrict={fillRouteWithDistrict}
                    onFillMyPending={() => handleFillRouteWithPoints(myPendingPoints)}
                    onFillFilteredPending={() =>
                      handleFillRouteWithPoints(filteredPendingPoints)
                    }
                    onFocusStop={(node) => {
                      navigateToPage('map');
                      if (node.pointId) setSelectedPointId(node.pointId);
                      setFocusTarget((prev) => ({
                        lat: node.lat,
                        lng: node.lng,
                        zoom: 14,
                        seq: (prev?.seq ?? 0) + 1,
                      }));
                    }}
                    onFitRouteBounds={() => {
                      navigateToPage('map');
                      setTimeout(() => setFitRouteSeq((s) => s + 1), 60);
                    }}
                  />
                </div>
              )}
            </main>
          </>
        )}

        {/* Object Passport Drawer (Works on BOTH Map page AND Table page!) */}
        {selectedPoint && mobileTab !== 'route' && (
          <PointDetailsPanel
            point={selectedPoint}
            districts={districts}
            onSetDistrict={async (pointId, districtId) => {
              await api.updatePoint(token, pointId, { districtId });
              await loadWorkspaceData(token);
              showToast('Район оновлено, межі перебудовано');
            }}
            selectedMonth={selectedMonth}
            colleagues={colleagues}
            currentUserEmail={session.email}
            routeStopNumber={routeOrderByPointId.get(selectedPoint.id) ?? null}
            isFullscreen={isFullscreen}
            onToggleInRoute={handleTogglePointInRoute}
            onSetAssignees={async (pointId, assignees) => {
              await api.updatePoint(token, pointId, { assignees });
              await loadWorkspaceData(token);
              showToast(
                assignees.length
                  ? `Закріплено за: ${assigneeNames(assignees)}`
                  : 'Відповідальних знято',
              );
            }}
            onClose={() => setSelectedPointId(null)}
            onEditPoint={(pt) => setEditingPoint(pt)}
            onDeletePoint={async (pointId) => {
              await api.deletePoint(token, pointId);
              setSelectedPointId(null);
              await loadWorkspaceData(token);
              showToast('Об’єкт видалено');
            }}
            onCreateEvent={async (pointId: string, input: CreateEventInput) => {
              await api.createEvent(token, pointId, input);
              await loadWorkspaceData(token);
              showToast('Запис обслуговування збережено');
            }}
            token={token}
            canEditLists={session.role === 'admin'}
            statuses={statuses}
            onSetCustomStatus={async (eventId, customStatusId) => {
              await api.updateEvent(token, eventId, { customStatusId });
              await loadWorkspaceData(token);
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
              await loadWorkspaceData(token);
            }}
            onUndoComplete={undoCompletion}
            onDeleteEvent={async (eventId) => {
              await api.deleteEvent(token, eventId);
              await loadWorkspaceData(token);
            }}
            onAddComment={async (pointId, content) => {
              await api.addComment(token, pointId, content);
              await loadWorkspaceData(token);
            }}
            onDeleteComment={async (commentId) => {
              await api.deleteComment(token, commentId);
              await loadWorkspaceData(token);
            }}
          />
        )}
      </div>

      {/* Mobile Bottom Navigation Bar: hidden in immersive fullscreen mode */}
      {!isFullscreen && (
      <nav className="md:hidden shrink-0 border-t border-[#e3e3df] bg-white pb-[env(safe-area-inset-bottom)] z-[1250]">
        <div className="h-14 grid grid-cols-4">
          <button
            type="button"
            onClick={() => navigateToPage('map')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition touch-manipulation ${
              mobileTab === 'map' ? 'text-[#111111] font-semibold' : 'text-[#767773]'
            }`}
          >
            <span
              className={`px-3 py-0.5 rounded-full ${
                mobileTab === 'map' ? 'bg-[#fdd746]' : ''
              }`}
            >
              <MapIcon className="w-4 h-4" />
            </span>
            <span>Карта</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedPointId(null);
              navigateToPage('table');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition touch-manipulation ${
              mobileTab === 'table' ? 'text-[#111111] font-semibold' : 'text-[#767773]'
            }`}
          >
            <span
              className={`px-3 py-0.5 rounded-full ${
                mobileTab === 'table' ? 'bg-[#fdd746]' : ''
              }`}
            >
              <Table2 className="w-4 h-4" />
            </span>
            <span>Таблиця ({points.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedPointId(null);
              setMobileTab('route');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition touch-manipulation ${
              mobileTab === 'route' ? 'text-[#111111] font-semibold' : 'text-[#767773]'
            }`}
          >
            <span
              className={`px-3 py-0.5 rounded-full relative ${
                mobileTab === 'route' ? 'bg-[#fdd746]' : ''
              }`}
            >
              <Navigation className="w-4 h-4" />
              {routeStops.length > 0 && (
                <span className="absolute -top-1 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#131515] text-[#fdd746] text-[9px] font-bold font-mono-num flex items-center justify-center">
                  {routeStops.length}
                </span>
              )}
            </span>
            <span>Маршрут</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAccessModal(true)}
            className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[#767773] active:text-[#111111] transition touch-manipulation"
          >
            <span className="px-3 py-0.5 rounded-full">
              <Users className="w-4 h-4" />
            </span>
            <span>Команда</span>
          </button>
        </div>
      </nav>
      )}

      {/* Create / Edit Object Modal */}
      {(showCreateModal || editingPoint) && (
        <PointFormModal
          token={token}
          canEditLists={session.role === 'admin'}
          initialCoords={pickedCoords}
          editingPoint={editingPoint}
          colleagues={colleagues}
          currentUserEmail={session.email}
          onClose={() => {
            setShowCreateModal(false);
            setEditingPoint(null);
            setPickedCoords(null);
          }}
          onSubmit={async (input: CreatePointInput) => {
            if (editingPoint) {
              await api.updatePoint(token, editingPoint.id, input);
              await loadWorkspaceData(token);
              showToast('Паспорт об’єкта оновлено');
            } else {
              const created = await api.createPoint(token, input);
              await loadWorkspaceData(token);
              if (activePage === 'map') {
                setSelectedPointId(created.id);
              }
              showToast('Об’єкт додано в базу «Явір-2000»');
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
