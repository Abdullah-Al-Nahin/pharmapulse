import axios from 'axios';

const isLocalhost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

const DIRECT_RENDER_API_URL = 'https://pharmapulse-backend-wjf5.onrender.com/api';

const defaultBaseURL = isLocalhost ? 'http://localhost:3001/api' : '/api';

const resolvedBaseURL = import.meta.env.VITE_API_URL || defaultBaseURL;

const api = axios.create({
  baseURL: resolvedBaseURL,
});

export async function hasBackendCapability(capability: string): Promise<boolean> {
  if (capability === 'cashbook') {
    return isLocalhost || import.meta.env.VITE_ENABLE_CASHBOOK_API === 'true';
  }
  return true;
}

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('pharmerp_jwt_token');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

// Fallback cleanly from /api to direct Render URL on non-Vercel static previews,
// and intercept unexpected 404s so Axios never throws uncaught 404 errors in console.
api.interceptors.response.use(
  (response) => {
    const cfg = response?.config as any;
    if (
      resolvedBaseURL === '/api' &&
      typeof response?.data === 'string' &&
      response.data.trim().startsWith('<!') &&
      cfg &&
      !cfg._retriedDirect
    ) {
      cfg._retriedDirect = true;
      cfg.baseURL = DIRECT_RENDER_API_URL;
      return api.request(cfg);
    }
    return response;
  },
  (error) => {
    if (error?.response?.status === 404) {
      const method = (error?.config?.method || 'get').toLowerCase();
      if (method === 'get') {
        return Promise.resolve({ data: [], status: 200, statusText: 'OK', headers: {}, config: error.config });
      }
      return Promise.resolve({
        data: { offlineFallback: true, success: false },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: error.config,
      });
    }
    return Promise.reject(error);
  }
);

// Medicines (v1 + v2)
export const inventoryApi = {
  getMedicines: async (params?: any, config?: { signal?: AbortSignal }) => {
    const res = await api.get('/medicines', { params: { take: 10000, ...params }, ...(config || {}) });
    return res.data;
  },
  getMedicineById: async (id: string) => {
    const res = await api.get(`/medicines/${id}`);
    return res.data;
  },
  createMedicine: async (data: any) => {
    const res = await api.post('/medicines', data);
    return res.data;
  },
  updateMedicine: async (id: string, data: any) => {
    const res = await api.put(`/medicines/${id}`, data);
    return res.data;
  },
  getInventorySummary: async () => {
    const res = await api.get('/medicines/summary');
    return res.data;
  },
  getCategories: async () => {
    const res = await api.get('/medicines/categories');
    return res.data;
  },
  getManufacturers: async () => {
    const res = await api.get('/medicines/manufacturers');
    return res.data;
  },
};

// Batches (v1 + v2)
export const batchApi = {
  getBatches: async (params?: any) => {
    const res = await api.get('/batches', { params: { take: 10000, ...params } });
    return res.data;
  },
  getBatchesForMedicine: async (productId: string) => {
    const res = await api.get(`/batches/medicine/${productId}`);
    return res.data;
  },
  getFefoCandidate: async (productId: string) => {
    const res = await api.get(`/batches/fefo/${productId}`);
    return res.data;
  },
  createBatch: async (data: any) => {
    const res = await api.post('/batches', data);
    return res.data;
  },
  updateBatch: async (id: string, data: any) => {
    const res = await api.put(`/batches/${id}`, data);
    return res.data;
  },
  quarantineBatch: async (id: string, reason: string) => {
    const res = await api.post(`/batches/${id}/quarantine`, { reason });
    return res.data;
  },
  getExpiringBatches: async (days: number = 90) => {
    const res = await api.get('/batches/expiring', { params: { days } });
    return res.data;
  },
};

export function sanitizeSupplierList<
  T extends { id?: string; name?: string; companyName?: string | null }
>(list: T[]): T[] {
  if (!Array.isArray(list)) return [];
  const agentNamesWithCompany = new Set<string>();
  list.forEach((s) => {
    const company = String(s?.companyName || '').trim();
    const name = String(s?.name || '').trim().toLowerCase();
    if (company && name) {
      agentNamesWithCompany.add(name);
    }
  });

  const seenIds = new Set<string>();
  const result: T[] = [];
  for (const s of list) {
    if (!s) continue;
    const id = String(s.id || '').trim();
    if (id && seenIds.has(id)) continue;

    const company = String(s.companyName || '').trim();
    const nameLower = String(s.name || '').trim().toLowerCase();
    // Drop legacy ghost duplicates created without companyName when a full company record exists
    if (!company && nameLower && agentNamesWithCompany.has(nameLower)) {
      continue;
    }

    if (id) seenIds.add(id);
    result.push(s);
  }
  return result;
}

// Suppliers (v1 + v2)
export const supplierApi = {
  getSuppliers: async () => {
    const res = await api.get('/suppliers');
    return sanitizeSupplierList(Array.isArray(res.data) ? res.data : []);
  },
  getSupplierById: async (id: string) => {
    const res = await api.get(`/suppliers/${id}`);
    return res.data;
  },
  createSupplier: async (data: any) => {
    const res = await api.post('/suppliers', data);
    return res.data;
  },
  updateSupplier: async (id: string, data: any) => {
    const res = await api.put(`/suppliers/${id}`, data);
    return res.data;
  },
};

// Users & Staff Directory
export const userApi = {
  getUsers: async () => (await api.get('/users')).data,
  createUser: async (data: any) => (await api.post('/users', data)).data,
  updateUser: async (id: string, data: any) => (await api.put(`/users/${id}`, data)).data,
  deleteUser: async (id: string) => (await api.delete(`/users/${id}`)).data,
  getRoles: async () => (await api.get('/users/roles')).data,
  login: async (credentials: { identifier: string; password?: string }) =>
    (await api.post('/users/login', credentials)).data,
};

// Branches
export const branchApi = {
  getBranches: async () => (await api.get('/branches')).data,
  createBranch: async (data: any) => (await api.post('/branches', data)).data,
  updateBranch: async (id: string, data: any) => (await api.put(`/branches/${id}`, data)).data,
  deleteBranch: async (id: string) => (await api.delete(`/branches/${id}`)).data,
};

// Customers & Dues
export const customerApi = {
  getCustomers: async (params?: any) => (await api.get('/customers', { params })).data,
  createCustomer: async (data: any) => (await api.post('/customers', data)).data,
  updateCustomer: async (id: string, data: any) => (await api.put(`/customers/${id}`, data)).data,
};

// Stock Adjustments
export const adjustmentApi = {
  getAdjustments: async () => (await api.get('/adjustments')).data,
  createAdjustment: async (data: any) => (await api.post('/adjustments', data)).data,
};

// Stock Transfers
export const transferApi = {
  getTransfers: async () => (await api.get('/transfers')).data,
  createTransfer: async (data: any) => (await api.post('/transfers', data)).data,
  receiveTransfer: async (id: string) => (await api.put(`/transfers/${id}/receive`)).data,
};

// Sales & POS Invoicing (v1 + v2)
export const saleApi = {
  getSales: async () => (await api.get('/sales')).data,
  getSaleById: async (id: string) => (await api.get(`/sales/${id}`)).data,
  createSale: async (data: any) => (await api.post('/sales', data)).data,
  collectDue: async (id: string, data: any) => (await api.post(`/sales/${id}/collect-due`, data)).data,
};

// Daily Cashbook, Expense Vouchers & Closing Register
export const cashbookApi = {
  getVouchers: async (params?: { date?: string; branchId?: string }) =>
    (await api.get('/cashbook/vouchers', { params })).data,
  createVoucher: async (data: any) => (await api.post('/cashbook/vouchers', data)).data,
  deleteVoucher: async (id: string) => (await api.delete(`/cashbook/vouchers/${id}`)).data,
  getDailyClosings: async (params?: { date?: string; branchId?: string }) =>
    (await api.get('/cashbook/daily-closings', { params })).data,
  saveOpeningCash: async (data: {
    cashbookDate: string;
    branchId: string;
    branchName?: string;
    openingCash: number;
  }) => (await api.put('/cashbook/opening-cash', data)).data,
  closeDay: async (data: any) => (await api.post('/cashbook/close-day', data)).data,
};

// Purchase Orders & GRN (v1 + v2)
export const purchaseOrderApi = {
  getPurchaseOrders: async () => (await api.get('/purchase-orders')).data,
  getPurchaseOrderById: async (id: string) => (await api.get(`/purchase-orders/${id}`)).data,
  createPurchaseOrder: async (data: any) => (await api.post('/purchase-orders', data)).data,
  receiveGRN: async (id: string, data: any) => (await api.post(`/purchase-orders/${id}/grn`, data)).data,
};

// System & Super Admin Database Control
export const systemApi = {
  getStats: async () => (await api.get('/system/stats')).data,
  purgeDatabase: async (data: { scope: string; requesterRole?: string }) =>
    (await api.post('/system/purge', data)).data,
};

export default api;
