// Remembers, per user on this device, which map layer and which area were open last.
export interface MapView {
  layer?: 'clean' | 'streets' | 'satellite';
  lat?: number;
  lng?: number;
  zoom?: number;
}

type ViewStorage = Pick<Storage, 'getItem' | 'setItem'>;

const keyFor = (owner: string) => `map-view:${owner.toLowerCase()}`;

export function loadMapView(storage: ViewStorage, owner: string): MapView {
  try {
    const saved = JSON.parse(storage.getItem(keyFor(owner)) ?? '{}') as MapView;
    const view: MapView = {};
    if (saved.layer && ['clean', 'streets', 'satellite'].includes(saved.layer)) {
      view.layer = saved.layer;
    }
    if ([saved.lat, saved.lng, saved.zoom].every((n) => Number.isFinite(n))) {
      view.lat = saved.lat;
      view.lng = saved.lng;
      view.zoom = saved.zoom;
    }
    return view;
  } catch {
    return {};
  }
}

export function saveMapView(storage: ViewStorage, owner: string, patch: MapView): void {
  try {
    storage.setItem(keyFor(owner), JSON.stringify({ ...loadMapView(storage, owner), ...patch }));
  } catch {
    // storage can be full or blocked: the map still works, it just forgets
  }
}
