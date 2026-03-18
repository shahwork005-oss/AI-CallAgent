from fastapi import FastAPI, HTTPException, Depends, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime
import json

from database import get_db, engine, Base
from models import Lead, Call, Appointment, Campaign
from config import settings

app = FastAPI(title="Tuljai AI Voice Agent Platform - Omnidimension")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

Base.metadata.create_all(bind=engine)

try:
    from agent import TuljaiVoiceAgent, create_sales_agent, create_appointment_agent
    omnidim_available = True
except ImportError:
    omnidim_available = False

omnidim_agent = None
if omnidim_available and settings.omnidim_api_key:
    try:
        omnidim_agent = create_sales_agent(settings.omnidim_api_key, settings.omnidim_agent_id)
    except Exception as e:
        print(f"Warning: Could not initialize Omnidimension agent: {e}")

class LeadCreate(BaseModel):
    name: str
    phone: str
    email: Optional[str] = None
    city: Optional[str] = None

class LeadResponse(BaseModel):
    id: int
    name: str
    phone: str
    email: Optional[str]
    city: Optional[str]
    status: str
    score: float
    
    class Config:
        from_attributes = True

class CallStartRequest(BaseModel):
    lead_id: int

class DispatchCallRequest(BaseModel):
    to_number: str
    from_number_id: Optional[int] = None
    lead_id: Optional[int] = None

class AppointmentCreate(BaseModel):
    lead_id: int
    title: str
    description: Optional[str] = None
    scheduled_at: datetime
    duration_minutes: int = 30

class CampaignCreate(BaseModel):
    name: str
    description: Optional[str] = None
    script: str

class AnalyticsResponse(BaseModel):
    total_leads: int
    qualified_leads: int
    total_calls: int
    completed_calls: int
    avg_call_duration: float
    conversion_rate: float

active_calls = {}

@app.get("/")
async def root():
    return {
        "message": "Tuljai AI Voice Agent Platform (Omnidimension)", 
        "status": "running",
        "omnidim_connected": omnidim_agent is not None
    }

@app.get("/api/health")
async def health_check():
    return {
        "status": "healthy", 
        "timestamp": datetime.utcnow().isoformat(),
        "omnidim_connected": omnidim_agent is not None
    }

@app.post("/api/leads", response_model=LeadResponse)
def create_lead(lead: LeadCreate, db: Session = Depends(get_db)):
    db_lead = Lead(**lead.model_dump())
    db.add(db_lead)
    db.commit()
    db.refresh(db_lead)
    return db_lead

@app.get("/api/leads")
def get_leads(skip: int = 0, limit: int = 100, search: str = None, db: Session = Depends(get_db)):
    query = db.query(Lead)
    
    if search:
        search_term = f"%{search}%"
        query = query.filter(
            (Lead.name.ilike(search_term)) |
            (Lead.phone.ilike(search_term)) |
            (Lead.email.ilike(search_term)) |
            (Lead.city.ilike(search_term))
        )
    
    total = query.count()
    leads = query.order_by(Lead.created_at.desc()).offset(skip).limit(limit).all()
    
    return {
        "leads": [LeadResponse.model_validate(l) for l in leads],
        "total": total,
        "skip": skip,
        "limit": limit
    }

@app.get("/api/leads/{lead_id}", response_model=LeadResponse)
def get_lead(lead_id: int, db: Session = Depends(get_db)):
    lead = db.query(Lead).filter(Lead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    return lead

@app.put("/api/leads/{lead_id}", response_model=LeadResponse)
def update_lead(lead_id: int, lead_data: dict, db: Session = Depends(get_db)):
    lead = db.query(Lead).filter(Lead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    for key, value in lead_data.items():
        setattr(lead, key, value)
    lead.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(lead)
    return lead

@app.delete("/api/leads/{lead_id}")
def delete_lead(lead_id: int, db: Session = Depends(get_db)):
    """Delete a lead"""
    lead = db.query(Lead).filter(Lead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    
    db.delete(lead)
    db.commit()
    
    return {"message": "Lead deleted successfully"}

@app.post("/api/leads/bulk")
def create_leads_bulk(leads: List[LeadCreate], db: Session = Depends(get_db)):
    """Bulk create leads from a list"""
    created_leads = []
    errors = []
    
    for i, lead_data in enumerate(leads):
        try:
            # Check if phone already exists
            existing = db.query(Lead).filter(Lead.phone == lead_data.phone).first()
            if existing:
                errors.append(f"Row {i+1}: Phone {lead_data.phone} already exists")
                continue
                
            db_lead = Lead(**lead_data.model_dump())
            db.add(db_lead)
            created_leads.append(db_lead)
        except Exception as e:
            errors.append(f"Row {i+1}: {str(e)}")
    
    db.commit()
    for lead in created_leads:
        db.refresh(lead)
    
    return {
        "created": len(created_leads),
        "errors": errors,
        "leads": created_leads
    }

@app.post("/api/calls/start")
async def start_call(request: CallStartRequest, db: Session = Depends(get_db)):
    lead = db.query(Lead).filter(Lead.id == request.lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    
    call = Call(
        lead_id=lead.id,
        status="initiated",
        direction="outbound",
        started_at=datetime.utcnow()
    )
    db.add(call)
    db.commit()
    db.refresh(call)
    
    active_calls[call.id] = {
        "call_id": call.id,
        "lead_id": lead.id,
        "phone": lead.phone,
        "status": "initiated",
        "start_time": datetime.utcnow()
    }
    
    return {
        "call_id": call.id,
        "lead_id": lead.id,
        "phone": lead.phone,
        "status": "initiated"
    }

@app.get("/api/calls/active")
async def get_active_calls():
    """Get active call requests"""
    return {"active_calls": list(active_calls.values())}

@app.delete("/api/calls/active")
async def clear_active_calls():
    """Clear all active calls (use when call is stuck)"""
    active_calls.clear()
    return {"status": "cleared", "message": "Active calls cleared. You can now make new calls."}

@app.post("/api/calls/dispatch")
async def dispatch_call(request: DispatchCallRequest, db: Session = Depends(get_db)):
    """Dispatch an actual call using Omnidimension"""
    if not omnidim_agent:
        raise HTTPException(status_code=503, detail="Omnidimension not configured")
    
    # Check for ongoing calls
    if active_calls:
        return {
            "status": "error",
            "message": "You have an ongoing call. Please wait for it to complete.",
            "active_calls": list(active_calls.values())
        }
    
    # Format phone number with country code if not present
    phone = request.to_number.replace(" ", "").replace("-", "")
    if not phone.startswith("+"):
        if phone.startswith("91") and len(phone) > 10:
            phone = "+" + phone
        elif len(phone) == 10:
            phone = "+91" + phone
        else:
            phone = "+" + phone
    
    print(f"Formatted phone: {phone}")
    
    # Get from_number_id from request or use default 2300
    from_number_id = request.from_number_id if request.from_number_id else 2300
    
    try:
        print(f"Dispatching call to {phone}, agent_id: {omnidim_agent.agent_id}, from_number_id: {from_number_id}")
        
        call_params = {
            "to_number": phone,
            "agent_id": omnidim_agent.agent_id,
            "from_number_id": from_number_id
        }
            
        response = omnidim_agent.dispatch_call(**call_params)
        print(f"Response: {response}")
        
        # Extract request_id from the response (Omnidimension returns 'requestId')
        request_id = None
        if isinstance(response, dict):
            if "json" in response:
                inner = response.get("json", {})
                if isinstance(inner, dict):
                    request_id = inner.get("requestId") or inner.get("request_id")
            else:
                request_id = response.get("requestId") or response.get("request_id")
        
        # Try to find lead by phone number
        lead_id = None
        lead = None
        if request.lead_id:
            lead_id = request.lead_id
            lead = db.query(Lead).filter(Lead.id == lead_id).first()
        else:
            # Try to find lead by phone
            lead = db.query(Lead).filter(Lead.phone == phone).first()
            if lead:
                lead_id = lead.id
        
        # Update lead with request_id if found
        if lead and request_id:
            lead.request_id = str(request_id)
            db.commit()
        
        # Create call record in database
        db_call = Call(
            lead_id=lead_id,
            status="initiated",
            direction="outbound",
            phone=phone,
            call_log_id=str(request_id) if request_id else None,
            started_at=datetime.utcnow()
        )
        db.add(db_call)
        db.commit()
        db.refresh(db_call)
        
        # Store as active call
        if request_id:
            active_calls[str(request_id)] = {
                "request_id": str(request_id),
                "call_id": db_call.id,
                "lead_id": lead_id,
                "to_number": phone,
                "started_at": datetime.utcnow().isoformat(),
                "db_call_id": db_call.id
            }
        
        return {
            "status": "initiated",
            "request_id": request_id,
            "call_id": db_call.id,
            "to_number": phone,
            "dispatch_status": response.get("json", {}).get("status") if isinstance(response, dict) else "unknown"
        }
    except Exception as e:
        print(e)
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/calls/{call_id}/status")
async def get_call_status(call_id: str):
    """Get status of an Omnidimension call"""
    if not omnidim_agent:
        raise HTTPException(status_code=503, detail="Omnidimension not configured")
    
    try:
        status = omnidim_agent.get_call_status(call_id)
        
        # Auto-clear active call if terminal state
        terminal_states = ['completed', 'ended', 'failed', 'no_answer', 'busy', 'cancelled', '未接听', '无法接通']
        if status.get('status') in terminal_states and call_id in active_calls:
            del active_calls[call_id]
            print(f"Auto-cleared active call: {call_id}")
        
        return status
    except Exception as e:
        print(e)
        # If error, try to clear the call anyway
        if call_id in active_calls:
            del active_calls[call_id]
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/calls/{call_id}/end")
async def end_call(call_id: int, db: Session = Depends(get_db)):
    call = db.query(Call).filter(Call.id == call_id).first()
    if not call:
        raise HTTPException(status_code=404, detail="Call not found")
    
    call.status = "completed"
    call.ended_at = datetime.utcnow()
    if call.started_at:
        call.duration = int((call.ended_at - call.started_at).total_seconds())
    db.commit()
    
    if call_id in active_calls:
        del active_calls[call_id]
    
    return {"call_id": call_id, "status": "completed"}

@app.get("/api/calls")
def get_calls(skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    total = db.query(Call).count()
    calls = db.query(Call).order_by(Call.started_at.desc()).offset(skip).limit(limit).all()
    result = []
    for c in calls:
        lead_name = c.lead.name if c.lead else "Unknown"
        result.append({
            "id": c.id, 
            "lead_id": c.lead_id, 
            "lead_name": lead_name,
            "phone": c.phone,
            "status": c.status, 
            "duration": c.duration, 
            "transcript": c.transcript,
            "summary": c.summary,
            "recording_url": c.recording_url,
            "call_log_id": c.call_log_id,
            "call_status": c.call_status,
            "call_conversation": c.call_conversation,
            "started_at": c.started_at.isoformat() if c.started_at else None,
            "ended_at": c.ended_at.isoformat() if c.ended_at else None
        })
    return {
        "calls": result,
        "total": total,
        "skip": skip,
        "limit": limit
    }

@app.get("/api/calls/{call_id}/details")
async def get_call_details(call_id: int, db: Session = Depends(get_db)):
    """Get call details including transcript and recording from Omnidimension"""
    if not omnidim_agent:
        raise HTTPException(status_code=503, detail="Omnidimension not configured")
    
    # Get the call from database
    call = db.query(Call).filter(Call.id == call_id).first()
    if not call:
        raise HTTPException(status_code=404, detail="Call not found")
    
    # Find the omnidim call_id from active_calls
    omnidim_call_id = None
    for cid, data in active_calls.items():
        if data.get("db_call_id") == call_id:
            omnidim_call_id = cid
            break
    
    # Also check call_id field stored in active_calls
    if not omnidim_call_id:
        for cid, data in active_calls.items():
            if data.get("db_call_id") == call_id:
                omnidim_call_id = cid
                break
    
    result = {
        "id": call.id,
        "lead_id": call.lead_id,
        "phone": call.phone,
        "status": call.status,
        "duration": call.duration,
        "transcript": call.transcript,
        "summary": call.summary,
        "recording_url": call.recording_url,
        "started_at": call.started_at.isoformat() if call.started_at else None,
        "ended_at": call.ended_at.isoformat() if call.ended_at else None,
        "omnidim_call_id": omnidim_call_id,
        "omnidim_details": None
    }
    
    # Try to get details from Omnidimension if we have a call_id
    if omnidim_call_id:
        try:
            details = omnidim_agent.get_call_details(omnidim_call_id)
            print(f"Call details from Omnidimension: {details}")
            result["omnidim_details"] = details
            
            # Update transcript and recording if available
            if details:
                # The response might be nested - find the actual data
                data = details
                if isinstance(details, dict):
                    # Check if data is nested
                    if "data" in details:
                        data = details["data"]
                    elif "results" in details:
                        data = details["results"]
                    elif "call_log" in details:
                        data = details["call_log"]
                
                if isinstance(data, dict):
                    # Extract transcript - check various possible field names
                    transcript = (
                        data.get("transcript") or 
                        data.get("transcription") or 
                        data.get("conversation_transcript") or
                        data.get("transcription_text") or
                        data.get("conversation_text")
                    )
                    if transcript:
                        call.transcript = str(transcript)
                    
                    # Extract summary
                    summary = data.get("summary") or data.get("call_summary") or data.get("description")
                    if summary:
                        call.summary = str(summary)
                    
                    # Extract recording URL - check various possible field names
                    recording_url = (
                        data.get("recording_url") or 
                        data.get("recording") or 
                        data.get("audio_url") or
                        data.get("recording_link") or
                        data.get("call_recording_url") or
                        data.get("voice_recording_url")
                    )
                    if recording_url:
                        call.recording_url = str(recording_url)
                    
                    # Extract duration
                    duration = data.get("duration") or data.get("call_duration") or data.get("duration_seconds")
                    if duration:
                        call.duration = int(duration)
                    
                    # Update status if available
                    status = data.get("status") or data.get("call_status")
                    if status:
                        call.status = str(status)
                    
                    db.commit()
                    db.refresh(call)
                    
                    # Update result
                    result["transcript"] = call.transcript
                    result["summary"] = call.summary
                    result["recording_url"] = call.recording_url
                    result["duration"] = call.duration
                    result["status"] = call.status
                    
        except Exception as e:
            print(f"Error fetching call details: {e}")
    
    return result

@app.post("/api/calls/{call_id}/refresh")
async def refresh_call_details(call_id: int, db: Session = Depends(get_db)):
    """Refresh call details from Omnidimension"""
    return await get_call_details(call_id, db)

@app.get("/api/calls/by-request/{request_id}")
async def get_call_by_request_id(request_id: str, db: Session = Depends(get_db)):
    """Get call details by request_id (dispatch request ID)"""
    call = db.query(Call).filter(Call.call_log_id == request_id).first()
    if not call:
        return {"call_log_id": request_id, "status": "not_found"}
    
    return {
        "id": call.id,
        "lead_id": call.lead_id,
        "phone": call.phone,
        "status": call.status,
        "call_status": call.call_status,
        "call_conversation": call.call_conversation,
        "recording_url": call.recording_url,
        "call_log_id": call.call_log_id,
        "duration": call.duration,
        "started_at": call.started_at.isoformat() if call.started_at else None,
        "ended_at": call.ended_at.isoformat() if call.ended_at else None
    }

@app.get("/api/calls/{call_log_id}/details-by-log-id")
async def get_call_log_details(call_log_id: str, db: Session = Depends(get_db)):
    """Get full call details by call_log_id from Omnidimension API"""
    if not omnidim_agent:
        raise HTTPException(status_code=503, detail="Omnidimension not configured")
    
    try:
        details = omnidim_agent.get_call_details(call_log_id)
        
        # Find the call in our database
        call = db.query(Call).filter(Call.call_log_id == str(call_log_id)).first()
        
        result = {
            "call_log_id": call_log_id,
            "omnidim_details": details,
            "db_call_id": call.id if call else None
        }
        
        # Extract call_conversation and recording_url from the response
        if details and "call_log_data" in details:
            call_data_list = details["call_log_data"]
            if call_data_list and len(call_data_list) > 0:
                call_data = call_data_list[0]
                result["call_conversation"] = call_data.get("call_conversation") or call_data.get("transcript")
                result["recording_url"] = call_data.get("recording_url") or call_data.get("internal_recording_url")
                result["call_status"] = call_data.get("call_status")
                
                # Update database if call exists
                if call:
                    if result["call_conversation"]:
                        call.call_conversation = str(result["call_conversation"])
                    if result["recording_url"]:
                        call.recording_url = str(result["recording_url"])
                    if result["call_status"]:
                        call.call_status = str(result["call_status"])
                    db.commit()
        
        return result
    except Exception as e:
        print(f"Error fetching call log details: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/omnidim/calls")
async def get_omnidim_call_logs(
    page: int = 1, 
    page_size: int = 10, 
    agent_id: int = None,
    call_status: str = None,
    db: Session = Depends(get_db)
):
    """Retrieve a list of call logs from Omnidimension with pagination"""
    if not omnidim_agent:
        raise HTTPException(status_code=503, detail="Omnidimension not configured")
    
    try:
        logs = omnidim_agent.get_all_call_logs(
            page=page,
            page_size=page_size,
            agent_id=agent_id,
            call_status=call_status
        )
        return logs
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/omnidim/agents")
async def list_omnidim_agents():
    """List all Omnidimension agents"""
    if not omnidim_agent:
        raise HTTPException(status_code=503, detail="Omnidimension not configured")
    
    try:
        agents = omnidim_agent.list_agents()
        return agents
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/omnidim/phone-numbers")
async def list_phone_numbers():
    """List available phone numbers"""
    if not omnidim_agent:
        raise HTTPException(status_code=503, detail="Omnidimension not configured")
    
    try:
        numbers = omnidim_agent.list_phone_numbers()
        return numbers
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/appointments")
def create_appointment(appointment: AppointmentCreate, db: Session = Depends(get_db)):
    db_appointment = Appointment(**appointment.model_dump())
    db.add(db_appointment)
    db.commit()
    db.refresh(db_appointment)
    return db_appointment

@app.get("/api/appointments")
def get_appointments(db: Session = Depends(get_db)):
    appointments = db.query(Appointment).order_by(Appointment.scheduled_at.desc()).all()
    return appointments

@app.post("/api/campaigns")
def create_campaign(campaign: CampaignCreate, db: Session = Depends(get_db)):
    db_campaign = Campaign(**campaign.model_dump())
    db.add(db_campaign)
    db.commit()
    db.refresh(db_campaign)
    return db_campaign

@app.get("/api/campaigns")
def get_campaigns(db: Session = Depends(get_db)):
    campaigns = db.query(Campaign).all()
    return campaigns

@app.get("/api/analytics", response_model=AnalyticsResponse)
def get_analytics(db: Session = Depends(get_db)):
    total_leads = db.query(Lead).count()
    qualified_leads = db.query(Lead).filter(Lead.status.in_(["qualified", "hot"])).count()
    total_calls = db.query(Call).count()
    completed_calls = db.query(Call).filter(Call.status == "completed").count()
    
    calls = db.query(Call).filter(Call.status == "completed").all()
    avg_duration = sum(c.duration for c in calls) / len(calls) if calls else 0
    conversion_rate = (qualified_leads / total_leads * 100) if total_leads > 0 else 0
    
    return AnalyticsResponse(
        total_leads=total_leads,
        qualified_leads=qualified_leads,
        total_calls=total_calls,
        completed_calls=completed_calls,
        avg_call_duration=avg_duration,
        conversion_rate=conversion_rate
    )

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
