# AI Voice Calling Agent Platform - Tuljai Enterprises

## Project Overview
- **Project Name**: Tuljai AI Voice Agent Platform
- **Type**: AI-Powered Voice Calling Platform
- **Core Functionality**: Automated outbound calling, appointment scheduling, and sales team assistance
- **Target Users**: Tuljai Enterprises sales team and customers

---

## Technical Stack
- **Voice**: LiveKit (Voice Agent)
- **Backend**: Python (FastAPI)
- **Frontend**: React + TypeScript + TailwindCSS
- **Database**: PostgreSQL with SQLAlchemy
- **LLM**: OpenAI GPT-4

---

## Module 1: Sales Pitch Outbound AI Agent

### Features
1. **Outbound Calling** - Auto-dial leads from campaign lists
2. **Natural Conversation** - Script-driven pitch with objection handling
3. **Lead Qualification** - Hot/Warm/Cold scoring, warm handoff
4. **Call Documentation** - Real-time transcription, auto summaries
5. **Analytics Dashboard** - Call metrics, conversion tracking

---

## Module 2: Appointment Scheduling AI Agent
- Automated scheduling/reminder calls
- Calendar integration
- Rescheduling/cancellation handling

---

## Module 3: Sales Manager In-Office AI Agent
- Voice assistant for sales team
- Real-time analytics & reporting
- Email integration, task management, AI coaching

---

## Database Schema
- leads, calls, appointments, agents, campaigns, users, transcriptions, summaries

---

## API Endpoints
- POST /api/calls/start, POST /api/calls/end
- GET/POST /api/leads, GET/POST /api/appointments
- GET /api/analytics

---

## Demo Deliverables (Day 2)
- [ ] Backend runs without errors
- [ ] LiveKit voice agent connects
- [ ] AI makes outbound call with conversation
- [ ] Real-time transcription displays
- [ ] Frontend call interface works
- [ ] Basic lead management functional

---

## Environment Variables
```
LIVEKIT_URL=
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=
OPENAI_API_KEY=
DATABASE_URL=
```
