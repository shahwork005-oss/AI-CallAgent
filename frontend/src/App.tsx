import { useState, useEffect, useRef } from 'react';
import Papa from 'papaparse';
import type { Lead, Analytics, Campaign, Call } from './types';
import { leadApi, callApi, analyticsApi, campaignApi } from './api';
import CallModal from './CallModal';

type Tab = 'dashboard' | 'calls' | 'leads' | 'appointments';

const mockTranscript = [
  { speaker: 'Agent', text: 'Hello! This is the AI assistant from Tuljai Enterprises. How may I help you today?' },
  { speaker: 'User', text: 'Hi, I am interested in learning more about your services.' },
  { speaker: 'Agent', text: 'Great to hear from you! We offer cutting-edge AI-powered solutions that help businesses automate customer engagement. Let me tell you about our Voice Calling Agent Platform...' },
  { speaker: 'User', text: 'That sounds interesting. What are the main benefits?' },
  { speaker: 'Agent', text: 'Our platform can automate outbound calling operations, streamline appointment scheduling, and assist your internal sales team - enabling you to scale customer engagement without adding headcount.' },
];

function App() {
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const [leads, setLeads] = useState<Lead[]>([]);
  const [leadsTotal, setLeadsTotal] = useState(0);
  const [leadsPage, setLeadsPage] = useState(1);
  const [leadsSearch, setLeadsSearch] = useState('');
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [callInProgress, setCallInProgress] = useState(false);
  const [transcript, setTranscript] = useState<{speaker: string; text: string}[]>(mockTranscript);
  const [newLead, setNewLead] = useState({ name: '', phone: '', email: '', city: '' });
  const [apiError, setApiError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentCallId, setCurrentCallId] = useState<string | null>(null);
  const [calls, setCalls] = useState<Call[]>([]);
  const [callsTotal, setCallsTotal] = useState(0);
  const [callsPage, setCallsPage] = useState(1);
  const [expandedCall, setExpandedCall] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [activeCalls, setActiveCalls] = useState<{ request_id: string; lead_id: number }[]>([]);
  const pollInterval = useRef<number | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  // Poll call status when call is in progress
  useEffect(() => {
    if (callInProgress && currentCallId) {
      pollInterval.current = setInterval(async () => {
        try {
          const statusRes = await callApi.getStatus(currentCallId);
          const status = statusRes.data;
          console.log('Call status:', status);
          
          // Check for transcript in call_log_data
          const callData = status.call_log_data?.[0];
          const currentStatus = callData?.status || status.status;
          
          // Update transcript if there's new transcript data
          if (callData?.transcript && Array.isArray(callData.transcript)) {
            const newTranscripts = callData.transcript.map((t: any) => ({
              speaker: t.role === 'agent' ? 'Agent' : 'User',
              text: t.message || t.content || ''
            }));
            if (newTranscripts.length > 0) {
              setTranscript(prev => {
                const lastMessages = prev.slice(-3);
                const hasNew = newTranscripts.some((nt: any) => 
                  !lastMessages.some(lm => lm.text === nt.text)
                );
                if (hasNew) {
                  return [...prev, ...newTranscripts];
                }
                return prev;
              });
            }
          }
          
          // Check if call ended (any terminal state)
          const terminalStates = ['completed', 'ended', 'failed', 'no_answer', 'busy', 'cancelled', '未接听', '无法接通', 'incompleted'];
          if (currentStatus && terminalStates.includes(currentStatus)) {
            setCallInProgress(false);
            setTranscript(prev => [...prev, { speaker: 'System', text: `Call ended. Status: ${currentStatus}` }]);
            if (pollInterval.current) {
              clearInterval(pollInterval.current);
            }
            setCurrentCallId(null);
            
            // Remove from active calls
            setActiveCalls(prev => prev.filter(c => c.request_id !== currentCallId));
            
            try {
              await callApi.clearActiveCalls();
            } catch (e) {}
          }
        } catch (err) {
          console.error('Error polling call status:', err);
          try {
            await callApi.clearActiveCalls();
          } catch (e) {}
        }
      }, 3000);
    }
    
    return () => {
      if (pollInterval.current) {
        clearInterval(pollInterval.current);
      }
    };
  }, [callInProgress, currentCallId]);

  // Fetch data when switching tabs
  useEffect(() => {
    if (activeTab === 'dashboard') {
      loadData();
    } else if (activeTab === 'leads') {
      loadLeads(1, leadsSearch);
    } else if (activeTab === 'calls') {
      loadCalls(1);
    }
  }, [activeTab]);

  const loadData = async () => {
    try {
      const [leadsRes, campaignsRes, analyticsRes] = await Promise.all([
        leadApi.getAll(0, 20, ''),
        campaignApi.getAll(),
        analyticsApi.get(),
      ]);
      setLeads(leadsRes.data.leads);
      setLeadsTotal(leadsRes.data.total);
      setCampaigns(campaignsRes.data.length > 0 ? campaignsRes.data : []);
      setAnalytics(analyticsRes.data);
      setApiError(null);
    } catch (err) {
      console.error('Failed to load data:', err);
      setApiError('Failed to connect to backend. Make sure backend is running on port 8000');
    } finally {
      setLoading(false);
    }
  };

  const loadLeads = async (page: number = 1, search: string = '') => {
    try {
      const skip = (page - 1) * 20;
      const res = await leadApi.getAll(skip, 20, search);
      setLeads(res.data.leads);
      setLeadsTotal(res.data.total);
      setLeadsPage(page);
      setLeadsSearch(search);
    } catch (err) {
      console.error('Failed to load leads:', err);
    }
  };

  const loadCalls = async (page: number = 1) => {
    try {
      const skip = (page - 1) * 10;
      const res = await callApi.getAll(skip, 10);
      setCalls(res.data.calls);
      setCallsTotal(res.data.total);
      setCallsPage(page);
    } catch (err) {
      console.error('Failed to load calls:', err);
    }
  };

  const startCall = async (lead: Lead) => {
    // Check if there's already a call in progress
    if (callInProgress) {
      setTranscript(prev => [...prev, { speaker: 'System', text: 'There is already a call in progress. Please wait.' }]);
      return;
    }
    
    setSelectedLead(lead);
    setCallInProgress(true);
    setTranscript([
      { speaker: 'System', text: `Calling ${lead.name} at ${lead.phone}...` },
    ]);
    
    try {
      const response = await callApi.dispatch(lead.phone);
      console.log('Dispatch response:', response.data);
      
      const requestId = response.data.request_id;
      
      // Check for error status
      if (response.data.status === 'error') {
        setCallInProgress(false);
        setTranscript(prev => [...prev, { speaker: 'System', text: `Error: ${response.data.message || 'Could not initiate call'}` }]);
        return;
      }
      
      setCurrentCallId(requestId);
      
      // Update lead with request_id for tracking
      if (requestId) {
        setLeads(leads.map(l => l.id === lead.id ? { ...l, request_id: requestId } : l));
        
        // Add to active calls tracking
        setActiveCalls(prev => [...prev, { request_id: requestId, lead_id: lead.id }]);
      }
      
      setTranscript(prev => [...prev, 
        { speaker: 'System', text: `Call initiated. Request ID: ${requestId || 'null'}` },
        ...(requestId ? [{ speaker: 'Agent', text: 'Hello! This is the AI assistant from Tuljai Enterprises. How may I help you today?' }] : [])
      ]);
    } catch (err: any) {
      console.error('Dispatch error:', err);
      setCallInProgress(false);
      setTranscript(prev => [...prev, { speaker: 'System', text: `Error: ${err.response?.data?.detail || err.message}` }]);
    }
  };

  const endCall = async () => {
    if (pollInterval.current) {
      clearInterval(pollInterval.current);
    }
    
    // Try to end the call on backend
    try {
      if (currentCallId) {
        await callApi.clearActiveCalls();
      }
    } catch (e) {
      console.error('Error ending call:', e);
    }
    
    setCallInProgress(false);
    setCurrentCallId(null);
    setTranscript(prev => [...prev, { speaker: 'System', text: 'Call ended by user.' }]);
  };

  const handleCloseCallModal = async () => {
    await endCall();
  };

  const addLead = async () => {
    if (newLead.name && newLead.phone) {
      try {
        const response = await leadApi.create({
          name: newLead.name,
          phone: newLead.phone,
          email: newLead.email || '',
          city: newLead.city || '',
          status: 'new',
          score: 0,
        });
        setLeads([response.data, ...leads]);
        setLeadsTotal(prev => prev + 1);
        setNewLead({ name: '', phone: '', email: '', city: '' });
      } catch (err) {
        console.error('Failed to add lead:', err);
      }
    }
  };

  const updateLead = async () => {
    if (editingLead) {
      try {
        await leadApi.update(editingLead.id, {
          name: editingLead.name,
          phone: editingLead.phone,
          email: editingLead.email,
          city: editingLead.city,
          status: editingLead.status,
        });
        setLeads(leads.map(l => l.id === editingLead.id ? editingLead : l));
        setEditingLead(null);
      } catch (err) {
        console.error('Failed to update lead:', err);
      }
    }
  };

  const deleteLead = async (id: number) => {
    if (confirm('Are you sure you want to delete this lead?')) {
      try {
        await leadApi.delete(id);
        setLeads(leads.filter(l => l.id !== id));
      } catch (err) {
        console.error('Failed to delete lead:', err);
      }
    }
  };

  const refreshCallDetails = async (callId: number) => {
    try {
      const response = await callApi.refreshDetails(callId);
      const updatedCall = response.data;
      
      // If call has call_log_id, fetch transcription and recording
      if (updatedCall.call_log_id) {
        try {
          const logDetails = await callApi.getDetailsByLogId(updatedCall.call_log_id);
          if (logDetails.data.call_conversation) {
            updatedCall.call_conversation = logDetails.data.call_conversation;
          }
          if (logDetails.data.recording_url) {
            updatedCall.recording_url = logDetails.data.recording_url;
          }
        } catch (e) {
          console.log('Could not fetch additional details from call_log_id');
        }
      }
      
      setCalls(calls.map(c => c.id === callId ? updatedCall : c));
    } catch (err) {
      console.error('Failed to refresh call details:', err);
    }
  };

  const handleBulkUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setUploadError(null);

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        try {
          const leadsData = results.data.map((row: any) => ({
            name: row.name || row.Name || row.NAME || '',
            phone: row.phone || row.Phone || row.PHONE || row.mobile || row.Mobile || '',
            email: row.email || row.Email || row.EMAIL || '',
            city: row.city || row.City || row.CITY || row.location || row.Location || '',
            status: 'new',
            score: 0,
          })).filter((lead: any) => lead.name && lead.phone);

          if (leadsData.length === 0) {
            setUploadError('No valid leads found in the file. Please ensure the file has "name" and "phone" columns.');
            setUploading(false);
            return;
          }

          const response = await leadApi.bulkCreate(leadsData);
          
          if (response.data.leads && response.data.leads.length > 0) {
            setLeads([...leads, ...response.data.leads]);
          }
          
          if (response.data.errors && response.data.errors.length > 0) {
            setUploadError(`Imported ${response.data.created} leads. ${response.data.errors.length} errors: ${response.data.errors.slice(0, 3).join(', ')}`);
          } else {
            setUploadError(null);
          }
        } catch (err: any) {
          setUploadError(err.response?.data?.detail || 'Failed to upload leads');
        } finally {
          setUploading(false);
          event.target.value = '';
        }
      },
      error: (error) => {
        setUploadError(`Failed to parse file: ${error.message}`);
        setUploading(false);
        event.target.value = '';
      }
    });
  };

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      hot: 'bg-red-100 text-red-800',
      warm: 'bg-orange-100 text-orange-800',
      qualified: 'bg-blue-100 text-blue-800',
      cold: 'bg-gray-100 text-gray-800',
      new: 'bg-green-100 text-green-800',
      called: 'bg-purple-100 text-purple-800',
    };
    return colors[status] || 'bg-gray-100 text-gray-800';
  };

  const isLeadBeingCalled = (lead: Lead) => {
    return lead.request_id && activeCalls.some(call => call.request_id === lead.request_id);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {apiError && (
        <div className="fixed top-4 right-4 bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded z-50">
          {apiError}
        </div>
      )}
      <aside className="w-64 bg-indigo-700 text-white shadow-lg fixed inset-y-0 left-0 z-40">
        <div className="p-6">
          <div className="flex items-center space-x-3 mb-8">
            <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center">
              <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
                <path d="M20.01 15.38c-1.23 0-2.42-.2-3.53-.56-.35-.12-.74-.03-1.01.24l-1.57 1.97c-2.83-1.35-5.48-3.9-6.89-6.83l1.95-1.66c.27-.28.35-.67.24-1.02-.37-1.11-.56-2.3-.56-3.53 0-.54-.45-.99-.99-.99H4.19C3.65 3 3 3.24 3 3.99 3 13.28 10.73 21 20.01 21c.71 0 .99-.63.99-1.18v-3.45c0-.54-.45-.99-.99-.99z"/>
              </svg>
            </div>
            <span className="text-xl font-bold">Tuljai AI</span>
          </div>
          <nav className="space-y-2">
            {(['dashboard', 'calls', 'leads', 'appointments'] as Tab[]).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`w-full px-4 py-3 rounded-lg text-sm font-medium transition-all text-left ${
                  activeTab === tab
                    ? 'bg-white/20 text-white'
                    : 'text-white/70 hover:text-white hover:bg-white/10'
                }`}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </nav>
        </div>
      </aside>

      <main className="flex-1 px-8 py-8 ml-64">
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              <div className="bg-white rounded-xl shadow-sm p-6 border border-slate-200">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-500">Total Leads</p>
                    <p className="text-3xl font-bold text-slate-800">{analytics?.total_leads ?? 0}</p>
                  </div>
                  <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
                    <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/>
                    </svg>
                  </div>
                </div>
              </div>
              <div className="bg-white rounded-xl shadow-sm p-6 border border-slate-200">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-500">Qualified Leads</p>
                    <p className="text-3xl font-bold text-slate-800">{analytics?.qualified_leads ?? 0}</p>
                  </div>
                  <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center">
                    <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>
                    </svg>
                  </div>
                </div>
              </div>
              <div className="bg-white rounded-xl shadow-sm p-6 border border-slate-200">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-500">Total Calls</p>
                    <p className="text-3xl font-bold text-slate-800">{analytics?.total_calls ?? 0}</p>
                  </div>
                  <div className="w-12 h-12 bg-purple-100 rounded-lg flex items-center justify-center">
                    <svg className="w-6 h-6 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/>
                    </svg>
                  </div>
                </div>
              </div>
              <div className="bg-white rounded-xl shadow-sm p-6 border border-slate-200">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-500">Conversion Rate</p>
                    <p className="text-3xl font-bold text-slate-800">{analytics?.conversion_rate ?? 0}%</p>
                  </div>
                  <div className="w-12 h-12 bg-orange-100 rounded-lg flex items-center justify-center">
                    <svg className="w-6 h-6 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"/>
                    </svg>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-slate-800">Call Status</h2>
                  <span className={`px-3 py-1 rounded-full text-xs font-medium ${callInProgress ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`}>
                    {callInProgress ? 'LIVE' : 'IDLE'}
                  </span>
                </div>
                <div className="p-6 text-center">
                  <div className={`w-16 h-16 mx-auto mb-4 rounded-full flex items-center justify-center ${callInProgress ? 'bg-red-100' : 'bg-slate-100'}`}>
                    <svg className={`w-8 h-8 ${callInProgress ? 'text-red-600' : 'text-slate-400'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/>
                    </svg>
                  </div>
                  {callInProgress ? (
                    <div>
                      <p className="font-semibold text-slate-800">{selectedLead?.name}</p>
                      <p className="text-sm text-slate-500 mb-4">{selectedLead?.phone}</p>
                      <p className="text-sm text-orange-600">Call in progress - check bottom right modal</p>
                    </div>
                  ) : (
                    <p className="text-slate-500">Select a lead and click Call to start</p>
                  )}
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200">
                  <h2 className="text-lg font-semibold text-slate-800">Active Campaigns</h2>
                </div>
                <div className="p-6 space-y-4">
                  {campaigns.map((campaign) => (
                    <div key={campaign.id} className="flex items-center justify-between p-4 bg-slate-50 rounded-lg">
                      <div>
                        <p className="font-medium text-slate-800">{campaign.name}</p>
                        <p className="text-sm text-slate-500">{campaign.description}</p>
                      </div>
                      <span className={`px-3 py-1 rounded-full text-xs font-medium ${campaign.is_active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
                        {campaign.is_active ? 'Active' : 'Paused'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-slate-800">Recent Leads</h2>
                  <div className="flex items-center space-x-2">
                    <input
                      type="text"
                      placeholder="Search leads..."
                      value={leadsSearch}
                      onChange={(e) => loadLeads(1, e.target.value)}
                      className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Name</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Phone</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">City</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Status</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Score
                        <span className="ml-1 text-slate-400 text-[10px]" title="Lead score (0-100) based on engagement and conversation quality">
                          (?)
                        </span>
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {leads.slice(0, 5).map((lead) => (
                      <tr key={lead.id} className="hover:bg-slate-50">
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-800">{lead.name}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">{lead.phone}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">{lead.city || '-'}</td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {isLeadBeingCalled(lead) ? (
                            <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
                              <svg className="w-3 h-3 mr-1 animate-pulse" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M20.01 15.38c-1.23 0-2.42-.2-3.53-.56-.35-.12-.74-.03-1.01.24l-1.57 1.97c-2.83-1.35-5.48-3.9-6.89-6.83l1.95-1.66c.27-.28.35-.67.24-1.02-.37-1.11-.56-2.3-.56-3.53 0-.54-.45-.99-.99-.99H4.19C3.65 3 3 3.24 3 3.99 3 13.28 10.73 21 20.01 21c.71 0 .99-.63.99-1.18v-3.45c0-.54-.45-.99-.99-.99z"/>
                              </svg>
                              Calling
                            </span>
                          ) : (
                            <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(lead.status)}`}>
                              {lead.status}
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">{lead.score}%</td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center space-x-2">
                            <button
                              onClick={() => startCall(lead)}
                              disabled={isLeadBeingCalled(lead) || callInProgress}
                              className={`text-sm font-medium ${
                                isLeadBeingCalled(lead) || callInProgress
                                  ? 'text-slate-400 cursor-not-allowed'
                                  : 'text-green-600 hover:text-green-800'
                              }`}
                            >
                              {isLeadBeingCalled(lead) ? 'Calling...' : 'Call'}
                            </button>
                            <button
                              onClick={() => setEditingLead(lead)}
                              className="text-blue-600 hover:text-blue-800 text-sm font-medium"
                            >
                              Edit
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'leads' && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <h2 className="text-lg font-semibold text-slate-800 mb-4">Add New Lead</h2>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <input
                  type="text"
                  placeholder="Name"
                  value={newLead.name}
                  onChange={(e) => setNewLead({ ...newLead, name: e.target.value })}
                  className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
                <input
                  type="text"
                  placeholder="Phone"
                  value={newLead.phone}
                  onChange={(e) => setNewLead({ ...newLead, phone: e.target.value })}
                  className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
                <input
                  type="email"
                  placeholder="Email"
                  value={newLead.email}
                  onChange={(e) => setNewLead({ ...newLead, email: e.target.value })}
                  className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
                <input
                  type="text"
                  placeholder="City"
                  value={newLead.city}
                  onChange={(e) => setNewLead({ ...newLead, city: e.target.value })}
                  className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
              <button
                onClick={addLead}
                className="mt-4 px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium"
              >
                Add Lead
              </button>
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-slate-800 mb-2">Bulk Upload Leads</h2>
                  <p className="text-sm text-slate-500">Upload CSV, XLS, or XLSX files with columns: name, phone, email, city</p>
                </div>
                <label className="cursor-pointer px-6 py-3 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium transition-colors">
                  <input
                    type="file"
                    accept=".csv,.xls,.xlsx"
                    onChange={handleBulkUpload}
                    className="hidden"
                    disabled={uploading}
                  />
                  {uploading ? 'Uploading...' : 'Upload File'}
                </label>
              </div>
              {uploadError && (
                <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg text-sm text-yellow-800">
                  {uploadError}
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-slate-800">All Leads ({leadsTotal})</h2>
                  <div className="flex items-center space-x-2">
                    <input
                      type="text"
                      placeholder="Search leads..."
                      value={leadsSearch}
                      onChange={(e) => loadLeads(1, e.target.value)}
                      className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Name</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Phone</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Email</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">City</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Status</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Score
                        <span className="ml-1 text-slate-400 text-[10px]" title="Lead score (0-100) based on engagement and conversation quality">
                          (?)
                        </span>
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {leads.map((lead) => (
                      <tr key={lead.id} className="hover:bg-slate-50">
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-800">{lead.name}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">{lead.phone}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">{lead.email}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">{lead.city || '-'}</td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {isLeadBeingCalled(lead) ? (
                            <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
                              <svg className="w-3 h-3 mr-1 animate-pulse" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M20.01 15.38c-1.23 0-2.42-.2-3.53-.56-.35-.12-.74-.03-1.01.24l-1.57 1.97c-2.83-1.35-5.48-3.9-6.89-6.83l1.95-1.66c.27-.28.35-.67.24-1.02-.37-1.11-.56-2.3-.56-3.53 0-.54-.45-.99-.99-.99H4.19C3.65 3 3 3.24 3 3.99 3 13.28 10.73 21 20.01 21c.71 0 .99-.63.99-1.18v-3.45c0-.54-.45-.99-.99-.99z"/>
                              </svg>
                              Calling
                            </span>
                          ) : (
                            <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(lead.status)}`}>
                              {lead.status}
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">{lead.score}%</td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center space-x-2">
                            <button
                              onClick={() => { setActiveTab('dashboard'); startCall(lead); }}
                              disabled={isLeadBeingCalled(lead) || callInProgress}
                              className={`text-sm font-medium ${
                                isLeadBeingCalled(lead) || callInProgress
                                  ? 'text-slate-400 cursor-not-allowed'
                                  : 'text-green-600 hover:text-green-800'
                              }`}
                            >
                              {isLeadBeingCalled(lead) ? 'Calling...' : 'Call'}
                            </button>
                            <button
                              onClick={() => setEditingLead(lead)}
                              className="text-blue-600 hover:text-blue-800 text-sm font-medium"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => deleteLead(lead.id)}
                              className="text-red-600 hover:text-red-800 text-sm font-medium"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {leadsTotal > 20 && (
                <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between">
                  <p className="text-sm text-slate-500">
                    Showing {((leadsPage - 1) * 20) + 1} to {Math.min(leadsPage * 20, leadsTotal)} of {leadsTotal} leads
                  </p>
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => loadLeads(leadsPage - 1, leadsSearch)}
                      disabled={leadsPage === 1}
                      className={`px-3 py-1.5 text-sm font-medium rounded-lg ${
                        leadsPage === 1
                          ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                      }`}
                    >
                      Previous
                    </button>
                    <button
                      onClick={() => loadLeads(leadsPage + 1, leadsSearch)}
                      disabled={leadsPage * 20 >= leadsTotal}
                      className={`px-3 py-1.5 text-sm font-medium rounded-lg ${
                        leadsPage * 20 >= leadsTotal
                          ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                      }`}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'calls' && (
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-lg font-semibold text-slate-800">Call History ({callsTotal})</h2>
            </div>
            {calls.length === 0 ? (
              <div className="text-center py-12">
                <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg className="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/>
                  </svg>
                </div>
                <p className="text-slate-500">No call history yet</p>
                <p className="text-sm text-slate-400 mt-2">Make calls to see them here</p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Lead ID</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Lead Name</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Phone</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Status</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Duration</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Started</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Recording</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase">Transcription</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {calls.map((call) => (
                        <tr key={call.id} className="hover:bg-slate-50">
                          <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-800">{call.lead_id || '-'}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">{call.lead_name || '-'}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">{call.phone || '-'}</td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                              call.status === 'completed' ? 'bg-green-100 text-green-800' :
                              call.status === 'failed' ? 'bg-red-100 text-red-800' :
                              'bg-yellow-100 text-yellow-800'
                            }`}>
                              {call.status}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">
                            {call.duration ? `${Math.floor(call.duration / 60)}m ${call.duration % 60}s` : '-'}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">
                            {call.started_at ? new Date(call.started_at).toLocaleString() : '-'}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            {call.recording_url ? (
                              <a 
                                href={call.recording_url} 
                                target="_blank" 
                                rel="noopener noreferrer" 
                                className="inline-flex items-center px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded transition-colors"
                              >
                                <svg className="w-3 h-3 mr-1" fill="currentColor" viewBox="0 0 24 24">
                                  <path d="M8 5v14l11-7z"/>
                                </svg>
                                Play
                              </a>
                            ) : (
                              <span className="inline-flex items-center px-3 py-1 bg-slate-100 text-slate-400 text-xs font-medium rounded cursor-not-allowed">
                                <svg className="w-3 h-3 mr-1" fill="currentColor" viewBox="0 0 24 24">
                                  <path d="M8 5v14l11-7z"/>
                                </svg>
                                N/A
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            {call.call_conversation ? (
                              <button
                                onClick={() => setExpandedCall(expandedCall === call.id ? null : call.id)}
                                className="inline-flex items-center px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded transition-colors"
                              >
                                <svg className="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
                                </svg>
                                {expandedCall === call.id ? 'Hide' : 'View'}
                              </button>
                            ) : (
                              <span className="inline-flex items-center px-3 py-1 bg-slate-100 text-slate-400 text-xs font-medium rounded cursor-not-allowed">
                                <svg className="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
                                </svg>
                                N/A
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {callsTotal > 10 && (
                  <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between">
                    <p className="text-sm text-slate-500">
                      Showing {((callsPage - 1) * 10) + 1} to {Math.min(callsPage * 10, callsTotal)} of {callsTotal} calls
                    </p>
                    <div className="flex items-center space-x-2">
                      <button
                        onClick={() => loadCalls(callsPage - 1)}
                        disabled={callsPage === 1}
                        className={`px-3 py-1.5 text-sm font-medium rounded-lg ${
                          callsPage === 1
                            ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                        }`}
                      >
                        Previous
                      </button>
                      <button
                        onClick={() => loadCalls(callsPage + 1)}
                        disabled={callsPage * 10 >= callsTotal}
                        className={`px-3 py-1.5 text-sm font-medium rounded-lg ${
                          callsPage * 10 >= callsTotal
                            ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                        }`}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
            {calls.some(c => expandedCall === c.id) && (
              <div className="border-t border-slate-200 p-6 bg-slate-50">
                {calls.filter(c => expandedCall === c.id).map(call => (
                  <div key={call.id}>
                    <h4 className="text-sm font-medium text-slate-800 mb-2">Transcript - Call #{call.id}</h4>
                    <div className="bg-white rounded-lg p-4 max-h-64 overflow-y-auto text-sm text-slate-600 whitespace-pre-wrap">
                      {call.call_conversation || 'No transcript available'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'appointments' && (
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
            <h2 className="text-lg font-semibold text-slate-800 mb-4">Appointments</h2>
            <div className="text-center py-12">
              <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
                </svg>
              </div>
              <p className="text-slate-500">No appointments scheduled</p>
              <p className="text-sm text-slate-400 mt-2">Calendar integration coming soon</p>
            </div>
          </div>
        )}
      </main>

      <CallModal
        isOpen={callInProgress}
        onClose={handleCloseCallModal}
        leadName={selectedLead?.name || 'Unknown'}
        leadPhone={selectedLead?.phone || ''}
        transcript={transcript}
      />

      {editingLead && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-slate-800">Edit Lead</h3>
              <button onClick={() => setEditingLead(null)} className="text-slate-400 hover:text-slate-600">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Name</label>
                <input
                  type="text"
                  value={editingLead.name}
                  onChange={(e) => setEditingLead({ ...editingLead, name: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  value={editingLead.phone}
                  onChange={(e) => setEditingLead({ ...editingLead, phone: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={editingLead.email || ''}
                  onChange={(e) => setEditingLead({ ...editingLead, email: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  value={editingLead.city || ''}
                  onChange={(e) => setEditingLead({ ...editingLead, city: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={editingLead.status}
                  onChange={(e) => setEditingLead({ ...editingLead, status: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                >
                  <option value="new">New</option>
                  <option value="contacted">Contacted</option>
                  <option value="qualified">Qualified</option>
                  <option value="hot">Hot</option>
                  <option value="warm">Warm</option>
                  <option value="cold">Cold</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end space-x-3 mt-6">
              <button
                onClick={() => setEditingLead(null)}
                className="px-4 py-2 text-slate-700 hover:bg-slate-100 rounded-lg font-medium"
              >
                Cancel
              </button>
              <button
                onClick={updateLead}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
