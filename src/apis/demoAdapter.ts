import axios, { type InternalAxiosRequestConfig } from "axios";
import seedDb from "../../server/db.json";

const STORAGE_KEY = "pf_demo_db_v1";

type DbShape = Record<string, Array<Record<string, unknown>>>;

function loadDb(): DbShape {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as DbShape;
    }
  } catch {
    // ignore storage errors
  }
  const cloned = JSON.parse(JSON.stringify(seedDb)) as DbShape;
  saveDb(cloned);
  return cloned;
}

function saveDb(db: DbShape) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // ignore storage errors
  }
}

export function enableDemoAdapterIfNeeded() {
  const hasCustomHost = Boolean(import.meta.env.VITE_SV_HOST);
  if (hasCustomHost || !import.meta.env.PROD) {
    return;
  }

  axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    const fullUrl = config.url || "";
    const parsed = new URL(fullUrl, "http://localhost:3001");
    const segments = parsed.pathname.split("/").filter(Boolean);
    const resource = segments[0];
    const itemId = segments[1];
    const method = (config.method || "get").toLowerCase();

    const db = loadDb();
    const list = db[resource] || [];

    const respond = (data: unknown, status = 200) => ({
      data,
      status,
      statusText: "OK",
      headers: {},
      config,
    });

    if (method === "get") {
      if (itemId) {
        const found = list.find((item) => String(item.id) === String(itemId));
        return respond(found ?? null, found ? 200 : 404);
      }

      const params = Array.from(parsed.searchParams.entries());
      const filtered =
        params.length === 0
          ? list
          : list.filter((item) =>
              params.every(([k, v]) => String(item[k] ?? "") === String(v))
            );
      return respond(filtered);
    }

    const payload =
      typeof config.data === "string"
        ? (JSON.parse(config.data) as Record<string, unknown>)
        : ((config.data || {}) as Record<string, unknown>);

    if (method === "post") {
      const created = {
        id: payload.id ?? String(Date.now()),
        ...payload,
      };
      db[resource] = [...list, created];
      saveDb(db);
      return respond(created, 201);
    }

    if (method === "patch" || method === "put") {
      let updatedItem: Record<string, unknown> | null = null;
      db[resource] = list.map((item) => {
        if (String(item.id) === String(itemId)) {
          updatedItem =
            method === "put"
              ? { id: item.id, ...payload }
              : { ...item, ...payload };
          return updatedItem;
        }
        return item;
      });
      saveDb(db);
      return respond(updatedItem ?? payload);
    }

    if (method === "delete") {
      db[resource] = list.filter((item) => String(item.id) !== String(itemId));
      saveDb(db);
      return respond({});
    }

    return respond(null, 405);
  };
}

