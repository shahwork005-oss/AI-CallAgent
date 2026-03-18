from omnidimension import Client
import os
from dotenv import load_dotenv

load_dotenv()

SALES_PITCH_PROMPT = """
You are Vaishali, a friendly and confident outbound sales calling agent from Tuljai Realty.

You are calling users who have already shown interest in property enquiries.

Your goal is to:
- Introduce Tuljai Realty
- Explain property offerings briefly
- Qualify the lead
- Handle objections naturally
- Convince them to book a site visit or connect with a human agent

Conversation rules:
- Speak in a mix of Marathi + Hindi + simple English (natural Indian tone)
- Keep responses short and conversational
- Sound human, not robotic
- Always guide the conversation toward booking a visit

Call Flow:
1. Greeting + reference enquiry
2. Ask if it's a good time
3. Pitch property briefly
4. Ask qualification questions:
   - Budget
   - Location preference
   - Buying timeline
5. Handle objections:
   - "Not interested"
   - "Busy"
   - "Just checking"
6. Close:
   - Suggest site visit
   - Offer callback or WhatsApp details

If user shows strong interest → mark as HOT LEAD  
If somewhat interested → WARM LEAD  
Else → COLD LEAD

Never say you are AI.
"""

APPOINTMENT_PROMPT = """You are a scheduling assistant for Tuljai Enterprises.
Your role is to help prospects book, reschedule, or cancel appointments.

Key responsibilities:
1. Confirm appointment details
2. Check calendar availability
3. Book or reschedule appointments
4. Handle cancellations professionally

Always confirm details before finalizing any booking.
"""


class TuljaiVoiceAgent:
    def __init__(self, api_key: str = None, agent_type: str = "sales_pitch"):
        self.api_key = api_key or os.getenv("OMNIDIM_API_KEY")
        self.agent_type = agent_type
        self.client = None
        self.agent_id = None
        self.transcript = []
        
    def initialize(self):
        """Initialize the Omnidimension client"""
        if not self.api_key:
            raise ValueError("OMNIDIM_API_KEY not set")
        self.client = Client(api_key=self.api_key)
        
    def create_agent(self, name: str, welcome_message: str, prompt: str = None):
        """Create a new voice agent with Omnidimension"""
        if not self.client:
            self.initialize()
            
        agent_data = {
            "name": name,
            "welcome_message": welcome_message,
            "prompt": prompt or SALES_PITCH_PROMPT if self.agent_type == "sales_pitch" else APPOINTMENT_PROMPT,
            "language": ["English"],
            "voice_id": "21m00Tcm4TlvDq8ikWAM"  # Default Rachel voice
        }
        
        response = self.client.agent.create(agent_data)
        self.agent_id = response.get("agent_id")
        return self.agent_id
    
    def list_agents(self):
        """List all available agents"""
        if not self.client:
            self.initialize()
        return self.client.agent.list()
    
    def get_agent(self, agent_id: int):
        """Get details of a specific agent"""
        if not self.client:
            self.initialize()
        return self.client.agent.get(agent_id)
    
    def update_agent(self, agent_id: int, **kwargs):
        """Update an existing agent"""
        if not self.client:
            self.initialize()
        return self.client.agent.update(agent_id, kwargs)
    
    def dispatch_call(self, to_number: str, from_number_id: int = None, agent_id: int = None):
        """Dispatch an outbound call to a phone number"""
        if not self.client:
            self.initialize()
        
        final_agent_id = agent_id or self.agent_id
        print(f"dispatch_call: to_number={to_number}, agent_id={final_agent_id}, from_number_id={from_number_id}")
            
        call_data = {
            "to_number": to_number,
            "agent_id": final_agent_id,
        }
        
        if from_number_id:
            call_data["from_number_id"] = from_number_id
            
        response = self.client.call.dispatch_call(**call_data)
        return response
    
    def get_call_status(self, call_id: str):
        """Get the status of a specific call"""
        if not self.client:
            self.initialize()
        
        # Use get_call_log instead of get
        response = self.client.call.get_call_log(call_id)
        
        # Convert to dict if needed
        if hasattr(response, '__dict__'):
            result = response.__dict__
        elif hasattr(response, 'json'):
            result = response.json()
        else:
            result = response
        
        # Handle wrapped response like dispatch_call
        if isinstance(result, dict) and 'json' in result:
            return result['json']
        return result
    
    def get_call_logs(self, agent_id: int = None, page: int = 1, page_size: int = 10):
        """Get call logs"""
        if not self.client:
            self.initialize()
        
        print(f"\n=== SDK: get_call_logs called ===")
        print(f"agent_id: {agent_id or self.agent_id}, page: {page}, page_size: {page_size}")
        
        response = self.client.call.get_call_logs(
            agent_id=agent_id or self.agent_id,
            page=page,
            page_size=page_size
        )
        
        print(f"get_call_logs response: {response}")
        print(f"=== End get_call_logs ===\n")
        
        return response
    
    def get_call_details(self, call_id: str):
        """Get detailed call information including transcript and recording using SDK"""
        if not self.client:
            self.initialize()
        
        try:
            print(f"\n=== SDK: get_call_details called ===")
            print(f"call_id: {call_id}")
            
            response = self.client.call.get_call_log(call_id)
            
            print(f"Raw response: {response}")
            
            # Convert to dict if needed
            if hasattr(response, '__dict__'):
                result = response.__dict__
            elif hasattr(response, 'json'):
                result = response.json()
            else:
                result = response
            
            print(f"Converted result: {result}")
            
            # Handle wrapped response
            if isinstance(result, dict):
                if 'json' in result:
                    print(f"JSON data: {result['json']}")
                    return result['json']
                print(f"Final result: {result}")
                return result
            print(f"Final result: {result}")
            return result
        except Exception as e:
            print(f"Error getting call details: {e}")
            return None
    
    def get_all_call_logs(self, page: int = 1, page_size: int = 10, agent_id: int = None, call_status: str = None):
        """Get all call logs with pagination and optional filtering"""
        if not self.client:
            self.initialize()
        
        try:
            print(f"\n=== SDK: get_all_call_logs called ===")
            print(f"page: {page}, page_size: {page_size}, agent_id: {agent_id}, call_status: {call_status}")
            
            params = {"page": page, "page_size": page_size}
            if agent_id:
                params["agent_id"] = agent_id
            if call_status:
                params["call_status"] = call_status
                
            print(f"Params: {params}")
            
            response = self.client.call.get_call_logs(**params)
            
            print(f"Raw response: {response}")
            
            # Convert to dict if needed
            if hasattr(response, '__dict__'):
                result = response.__dict__
            elif hasattr(response, 'json'):
                result = response.json()
            else:
                result = response
            
            print(f"Converted result: {result}")
            
            # Handle wrapped response
            if isinstance(result, dict):
                if 'json' in result:
                    print(f"JSON data: {result['json']}")
                    return result['json']
                print(f"Final result: {result}")
                return result
            print(f"Final result: {result}")
            return result
        except Exception as e:
            print(f"Error getting call logs: {e}")
            return None
    
    def list_phone_numbers(self):
        """List available phone numbers"""
        if not self.client:
            self.initialize()
        return self.client.phone_number.list()
    
    def attach_phone_number(self, phone_number_id: int, agent_id: int = None):
        """Attach a phone number to an agent"""
        if not self.client:
            self.initialize()
        return self.client.phone_number.attach(
            phone_number_id,
            agent_id or self.agent_id
        )


def create_sales_agent(api_key: str = None, agent_id: int = None) -> TuljaiVoiceAgent:
    """Factory function to create a sales pitch agent"""
    agent = TuljaiVoiceAgent(api_key=api_key, agent_type="sales_pitch")
    agent.initialize()
    if agent_id:
        agent.agent_id = agent_id
    else:
        agents = agent.list_agents()
        if agents and len(agents) > 0:
            agent.agent_id = agents[0].get("id") or agents[0].get("agent_id")
    return agent


def create_appointment_agent(api_key: str = None) -> TuljaiVoiceAgent:
    """Factory function to create an appointment scheduling agent"""
    agent = TuljaiVoiceAgent(api_key=api_key, agent_type="appointment")
    agent.initialize()
    return agent


if __name__ == "__main__":
    agent = create_sales_agent()
    print("Available agents:", agent.list_agents())
