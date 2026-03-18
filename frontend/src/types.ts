export interface Lead {
  id: number;
  name: string;
  phone: string;
  email?: string;
  city?: string;
  status: string;
  score: number;
  request_id?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface Call {
  id: number;
  lead_id: number;
  lead_name?: string;
  phone?: string;
  status: string;
  direction: string;
  duration: number;
  transcript?: string;
  summary?: string;
  recording_url?: string;
  call_log_id?: string | null;
  call_status?: string | null;
  call_conversation?: string | null;
  started_at?: string;
  ended_at?: string;
}

export interface Appointment {
  id: number;
  lead_id: number;
  title: string;
  description?: string;
  scheduled_at: string;
  duration_minutes: number;
  status: string;
}

export interface Campaign {
  id: number;
  name: string;
  description?: string;
  script?: string;
  is_active: boolean;
}

export interface Analytics {
  total_leads: number;
  qualified_leads: number;
  total_calls: number;
  completed_calls: number;
  avg_call_duration: number;
  conversion_rate: number;
}

export interface ActiveCall {
  call_id: number;
  lead_id: number;
  phone: string;
  status: string;
  start_time: string;
}
