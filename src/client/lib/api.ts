import type {
  AddAuthorizedUserInput,
  AuthorizedUserDto,
  AuthSessionDto,
  CreateEventInput,
  CreatePointInput,
  ListItemDto,
  PointCommentDto,
  RealtimeMapEvent,
  ServiceEventDto,
  ServicePointDto,
  UpdateEventInput,
  UpdatePointInput,
} from '../../shared/schemas.js';

export type ListName = 'equipment' | 'categories' | 'statuses';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function apiRequest<T>(
  token: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...init,
    headers,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      payload?.message ?? `Помилка запиту (${res.status})`,
      res.status,
      payload?.code,
    );
  }

  return payload as T;
}

export const api = {
  getMe(token: string) {
    return apiRequest<AuthSessionDto>(token, '/api/auth/me');
  },

  listPoints(token: string) {
    return apiRequest<ServicePointDto[]>(token, '/api/points');
  },

  createPoint(token: string, input: CreatePointInput) {
    return apiRequest<ServicePointDto>(token, '/api/points', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updatePoint(token: string, id: string, input: UpdatePointInput) {
    return apiRequest<ServicePointDto>(token, `/api/points/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  deletePoint(token: string, id: string) {
    return apiRequest<void>(token, `/api/points/${id}`, {
      method: 'DELETE',
    });
  },

  createEvent(token: string, pointId: string, input: CreateEventInput) {
    return apiRequest<ServiceEventDto>(token, `/api/points/${pointId}/events`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateEvent(token: string, eventId: string, input: UpdateEventInput) {
    return apiRequest<ServiceEventDto>(token, `/api/events/${eventId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  deleteEvent(token: string, eventId: string) {
    return apiRequest<void>(token, `/api/events/${eventId}`, {
      method: 'DELETE',
    });
  },

  addComment(token: string, pointId: string, content: string) {
    return apiRequest<PointCommentDto>(token, `/api/points/${pointId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    });
  },

  deleteComment(token: string, commentId: string) {
    return apiRequest<void>(token, `/api/comments/${commentId}`, {
      method: 'DELETE',
    });
  },

  listItems(token: string, list: ListName) {
    return apiRequest<ListItemDto[]>(token, `/api/${list}`);
  },

  addItem(token: string, list: ListName, name: string) {
    return apiRequest<ListItemDto>(token, `/api/${list}`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  removeItem(token: string, list: ListName, id: number) {
    return apiRequest<void>(token, `/api/${list}/${id}`, {
      method: 'DELETE',
    });
  },

  listAuthorizedUsers(token: string) {
    return apiRequest<AuthorizedUserDto[]>(token, '/api/access/users');
  },

  addAuthorizedUser(token: string, input: AddAuthorizedUserInput) {
    return apiRequest<AuthorizedUserDto>(token, '/api/access/users', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  removeAuthorizedUser(token: string, id: string) {
    return apiRequest<void>(token, `/api/access/users/${id}`, {
      method: 'DELETE',
    });
  },
};

export function connectRealtimeStream(
  token: string,
  callbacks: {
    onEvent: (evt: RealtimeMapEvent) => void;
    onConnectionChange?: (connected: boolean) => void;
  },
): () => void {
  const url = `/api/stream?token=${encodeURIComponent(token)}`;
  const source = new EventSource(url);

  source.onopen = () => {
    callbacks.onConnectionChange?.(true);
  };

  source.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data) as RealtimeMapEvent;
      callbacks.onEvent(parsed);
    } catch {
      // ignore malformed messages
    }
  };

  source.onerror = () => {
    callbacks.onConnectionChange?.(false);
  };

  return () => {
    source.close();
  };
}
