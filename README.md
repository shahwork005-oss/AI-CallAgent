# Tuljai AI Voice Agent Platform

AI-powered voice calling platform for Tuljai Enterprises built by Eleventics.

## Features

1. **Sales Pitch Outbound AI Agent** - Automated outbound calling with natural conversation
2. **Appointment Scheduling AI Agent** - Calendar integration and appointment management
3. **Sales Manager In-Office AI Agent** - Voice assistant for internal sales team

## Tech Stack

- **Backend**: Python FastAPI + Omnidimension Voice AI + OpenAI GPT-4
- **Frontend**: React + TypeScript + TailwindCSS
- **Database**: PostgreSQL (via SQLAlchemy)

## Quick Start

### Prerequisites

- Node.js 18+
- Python 3.10+
- PostgreSQL (optional for demo)
- Omnidimension account (for voice) - https://omnidim.io
- OpenAI API key

### Backend Setup

```bash
cd backend
pip install -r requirements.txt

# Configure environment variables in .env
# Update OMNIDIM_API_KEY, OPENAI_API_KEY, DATABASE_URL

# Run the backend server
cd backend
python -m uvicorn main:app --reload
```

Backend runs at: http://localhost:8000

### Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Frontend runs at: http://localhost:5173

## Demo Mode

The frontend includes a fully functional demo mode with:
- Mock data for leads, campaigns, and analytics
- Interactive call simulation interface
- Live transcript display
- Lead management with add functionality

## Omnidimension Setup

1. Create an account at https://omnidim.io
2. Get your API key from the dashboard
3. Purchase a phone number (if needed for outbound calls)
4. Create your voice agent with the desired prompt
5. Update `.env` with your `OMNIDIM_API_KEY`

## API Endpoints

- `GET /api/leads` - List all leads
- `POST /api/leads` - Create new lead
- `POST /api/calls/start` - Start outbound call (local)
- `POST /api/calls/dispatch` - Dispatch call via Omnidimension
- `GET /api/calls/{id}/status` - Get call status
- `POST /api/calls/{id}/end` - End call
- `GET /api/analytics` - Get dashboard analytics
- `GET /api/omnidim/agents` - List Omnidimension agents
- `GET /api/omnidim/phone-numbers` - List available phone numbers
- `WS /ws/calls/{id}` - Real-time call updates

## Project Structure

```
AI-CallAgent/
├── backend/
│   ├── main.py          # FastAPI application
│   ├── agent.py         # Omnidimension voice agent
│   ├── models.py        # Database models
│   ├── database.py      # SQLAlchemy setup
│   ├── config.py        # Configuration
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── App.tsx      # Main dashboard
│   │   ├── api.ts       # API client
│   │   └── types.ts     # TypeScript types
│   └── package.json
└── SPEC.md
```

## Configuration

Edit `backend/.env` with your credentials:

```env
OMNIDIM_API_KEY=your_omnidim_api_key
OPENAI_API_KEY=your_openai_key
DATABASE_URL=postgresql://user:password@localhost:5432/tuljai_db
```
