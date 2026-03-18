import { useEffect, useRef } from 'react';

interface TranscriptMessage {
  speaker: string;
  text: string;
}

interface CallModalProps {
  isOpen: boolean;
  onClose: () => void;
  leadName: string;
  leadPhone: string;
  transcript: TranscriptMessage[];
}

export default function CallModal({ isOpen, onClose, leadName, leadPhone, transcript }: CallModalProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transcript]);

  if (!isOpen) return null;

  return (
    <div className="fixed bottom-4 right-4 w-80 bg-white rounded-xl shadow-2xl border border-slate-200 z-50 overflow-hidden">
      <div className="bg-indigo-600 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
          </span>
          <span className="text-white font-medium text-sm">In Call</span>
        </div>
        <button
          onClick={onClose}
          className="text-white/80 hover:text-white transition-colors"
          title="Minimize"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
          </svg>
        </button>
      </div>

      <div className="p-3 bg-slate-50 border-b border-slate-200">
        <p className="font-semibold text-slate-800 text-sm">{leadName}</p>
        <p className="text-xs text-slate-500">{leadPhone}</p>
      </div>

      <div 
        ref={scrollRef}
        className="h-48 overflow-y-auto p-3 space-y-2"
      >
        {transcript.map((msg, i) => (
          <div 
            key={i} 
            className={`text-xs p-2 rounded-lg ${
              msg.speaker === 'Agent' 
                ? 'bg-blue-50 text-blue-800 ml-4' 
                : msg.speaker === 'User' 
                  ? 'bg-green-50 text-green-800 mr-4' 
                  : 'bg-orange-50 text-orange-800 text-center'
            }`}
          >
            <span className="font-medium">{msg.speaker}:</span> {msg.text}
          </div>
        ))}
      </div>
    </div>
  );
}
