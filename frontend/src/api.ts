import axios from 'axios';
import type { Lead, Call, Appointment, Campaign, Analytics } from './types';

const API_URL = 'http://localhost:8000/api';

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const leadApi = {
  getAll: (skip?: number, limit?: number, search?: string) => {
    const params = new URLSearchParams();
    if (skip !== undefined) params.append('skip', String(skip));
    if (limit !== undefined) params.append('limit', String(limit));
    if (search) params.append('search', search);
    return api.get<{ leads: Lead[]; total: number; skip: number; limit: number }>(`/leads?${params.toString()}`);
  },
  getById: (id: number) => api.get<Lead>(`/leads/${id}`),
  create: (lead: Omit<Lead, 'id'>) => api.post<Lead>('/leads', lead),
  update: (id: number, data: Partial<Lead>) => api.put<Lead>(`/leads/${id}`, data),
  delete: (id: number) => api.delete(`/leads/${id}`),
  bulkCreate: (leads: Omit<Lead, 'id'>[]) => api.post<{ created: number; errors: string[]; leads: Lead[] }>('/leads/bulk', leads),
};

export const callApi = {
  start: (leadId: number) => api.post<{ call_id: number; lead_id: number; phone: string; status: string }>('/calls/start', { lead_id: leadId }),
  dispatch: (toNumber: string, fromNumberId?: number) => api.post<{ status: string; request_id: string; call_id: number; to_number: string }>('/calls/dispatch', { to_number: toNumber, from_number_id: fromNumberId }),
  end: (callId: number) => api.post(`/calls/${callId}/end`),
  getStatus: (callId: string) => api.get(`/calls/${callId}/status`),
  clearActiveCalls: () => api.delete('/calls/active'),
  getAll: (skip?: number, limit?: number) => {
    const params = new URLSearchParams();
    if (skip !== undefined) params.append('skip', String(skip));
    if (limit !== undefined) params.append('limit', String(limit));
    return api.get<{ calls: Call[]; total: number; skip: number; limit: number }>(`/calls?${params.toString()}`);
  },
  getDetails: (callId: number) => api.get<Call>(`/calls/${callId}/details`),
  refreshDetails: (callId: number) => api.post<Call>(`/calls/${callId}/refresh`),
  getByRequestId: (requestId: string) => api.get<Call>(`/calls/by-request/${requestId}`),
  getDetailsByLogId: (callLogId: string) => api.get<{ call_log_id: string; call_conversation?: string; recording_url?: string; call_status?: string }>(`/calls/${callLogId}/details-by-log-id`),
};

export const appointmentApi = {
  getAll: () => api.get<Appointment[]>('/appointments'),
  create: (appointment: Omit<Appointment, 'id'>) => api.post<Appointment>('/appointments', appointment),
};

export const campaignApi = {
  getAll: () => api.get<Campaign[]>('/campaigns'),
  create: (campaign: Omit<Campaign, 'id'>) => api.post<Campaign>('/campaigns', campaign),
};

export const analyticsApi = {
  get: () => api.get<Analytics>('/analytics'),
};

export default api;
