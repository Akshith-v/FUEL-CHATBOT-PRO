from fastapi import FastAPI, HTTPException, Depends, File, UploadFile
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware
from typing import Dict, Any, List, Optional
import random
from databases import Database # For PostgreSQL connection
import math
import csv  # <-- ADDED
import io   # <-- ADDED

# --- Security Imports ---
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from passlib.context import CryptContext # For password hashing
from jose import JWTError, jwt # For tokens
import datetime

# --- 1. APP SETUP & DATABASE CONNECTION ---
app = FastAPI(
    title="Fuel Bot API",
    description="Backend for Fuel Bot Chatbot and Admin Panel"
)

DATABASE_URL = "postgresql://zagent_user:P@ssw0rd@192.168.100.6:5432/zagent_db" # Use your actual details
database = Database(DATABASE_URL)

# --- 2. SECURITY & TOKEN SETUP ---
SECRET_KEY = "YOUR_VERY_SECRET_KEY_CHANGE_THIS" # Change this to a long random string
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 # Token lasts 60 minutes

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/admin/auth/login")

# --- Security Helper Functions ---
def verify_password(plain_password, hashed_password):
    return pwd_context.verify(plain_password, hashed_password)

def create_access_token(data: dict, expires_delta: Optional[datetime.timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.datetime.utcnow() + expires_delta
    else:
        expire = datetime.datetime.utcnow() + datetime.timedelta(minutes=15)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

# --- FastAPI Lifespan Events ---
@app.on_event("startup")
async def startup():
    try: await database.connect(); print("✅ Database connection established.")
    except Exception as e: print(f"🚨 Failed to connect to database: {e}")
@app.on_event("shutdown")
async def shutdown(): await database.disconnect(); print("❌ Database connection closed.")

# --- 3. CORS CONFIGURATION ---
origins = [ 
    "http://127.0.0.1:5500", "http://localhost:5500",
    "http://127.0.0.1:5501", "http://localhost:5501" 
]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

# --- 4. PYDANTIC MODELS ---
class EmployeeIdLookupRequest(BaseModel):
    employee_id: str
class FakeOtpRequest(BaseModel):
    company: str; employee_id: str; otp: str 
class FuelSubmitRequest(BaseModel):
    company: str; employee_id: str; pr_id: str; vendor: str; quantity: float; rate: float
class Token(BaseModel):
    access_token: str
    token_type: str

class EmployeeCreate(BaseModel):
    employee_id: str
    name: str
    card_no: str
    aadhaar_last4: str
    dob: str
    pan_first4: str
    company: Optional[str] = None # For Super Admin to specify company

class EmployeeUpdate(BaseModel):
    name: str
    card_no: str
    aadhaar_last4: str
    dob: str
    pan_first4: str
    status: str

class PRCreate(BaseModel):
    pr_id: str
    budget: float
    vehicle: Optional[str] = None
    company: Optional[str] = None # For Super Admin to specify company

# --- 5. CHATBOT API ENDPOINTS (/api/...) ---
# (These are unchanged)
@app.post("/api/find_employee_by_id")
async def find_employee_by_id(request: EmployeeIdLookupRequest):
    query = "SELECT company, name, status FROM employees WHERE employee_id = :employee_id"
    employee = await database.fetch_one(query=query, values={"employee_id": str(request.employee_id)})
    if not employee: raise HTTPException(status_code=404, detail="Employee ID not found.")
    if employee['status'] != 'Active':
        raise HTTPException(status_code=403, detail="Employee account is inactive.")
    return {"success": True, "company": employee['company'], "name": employee['name']}
@app.post("/api/verify_fake_otp")
async def verify_fake_otp(request: FakeOtpRequest):
    if not request.otp or not request.otp.isdigit() or len(request.otp) != 4:
         raise HTTPException(status_code=400, detail="Invalid OTP format. Please enter 4 digits.")
    query = "SELECT name FROM employees WHERE company = :company AND employee_id = :employee_id"
    employee = await database.fetch_one(query=query, values={"company": request.company.upper(), "employee_id": str(request.employee_id)})
    if not employee: raise HTTPException(status_code=404, detail="Employee not found during OTP check.")
    return { "success": True, "name": employee['name'] }
@app.post("/api/submit_fuel_request")
async def submit_fuel_request(request: FuelSubmitRequest):
    pr_query = "SELECT budget FROM purchase_requests WHERE company = :company AND pr_id = :pr_id" # AND status = 'Open'
    pr_details = await database.fetch_one(query=pr_query, values={"company": request.company.upper(), "pr_id": request.pr_id})
    if not pr_details: raise HTTPException(status_code=404, detail=f"PR ID {request.pr_id} not found.")
    emp_query = "SELECT card_no, status FROM employees WHERE company = :company AND employee_id = :employee_id"
    employee = await database.fetch_one(query=emp_query, values={"company": request.company.upper(), "employee_id": str(request.employee_id)})
    if not employee: raise HTTPException(status_code=404, detail="Employee not found.")
    if employee['status'] != 'Active': raise HTTPException(status_code=403, detail="Employee account is inactive.")
    total_cost = request.quantity * request.rate
    transaction_id = f"TXN{request.employee_id}{random.randint(1000, 9999)}"
    card_number = employee['card_no'] if employee and employee['card_no'] else 'N/A'
    try:
        insert_query = """
            INSERT INTO fuel_requests_log (
                transaction_id, employee_id, company, pr_id, vendor, 
                quantity, rate, total_cost, status
            ) VALUES (
                :transaction_id, :employee_id, :company, :pr_id, :vendor, 
                :quantity, :rate, :total_cost, :status
            )
        """
        insert_values = {
            "transaction_id": transaction_id, "employee_id": request.employee_id,
            "company": request.company.upper(), "pr_id": request.pr_id, "vendor": request.vendor,
            "quantity": request.quantity, "rate": request.rate, "total_cost": total_cost,
            "status": "SUCCESS"
        }
        await database.execute(query=insert_query, values=insert_values)
        print(f"✅ Successfully saved transaction {transaction_id} to fuel_requests_log.")
    except Exception as e:
        print(f"🚨 CRITICAL: Failed to save transaction {transaction_id} to DB. Error: {e}")
    return {
        "success": True, "message": "Validation successful. Fuel quantity approved.",
        "summary": { 
            "Employee ID": request.employee_id, "PR No": request.pr_id, "Requested Qty": f"{request.quantity} L", 
            "Fuel Price": f"₹{request.rate}/L", "Card Type": request.vendor, "Card No": card_number, 
            "Net Price": f"₹{total_cost:.2f}", "Status": "Card Recharged Successfully", "Transaction ID": transaction_id 
        }
    }

# --- 6. ADMIN API ENDPOINTS ---

@app.post("/admin/auth/login", response_model=Token)
async def login_for_access_token(form_data: OAuth2PasswordRequestForm = Depends()):
    query = "SELECT * FROM admins WHERE username = :username"
    user = await database.fetch_one(query=query, values={"username": form_data.username})
    if not user or not verify_password(form_data.password, user['hashed_password']):
        raise HTTPException(
            status_code=401,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    access_token_expires = datetime.timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={
            "sub": user['username'],
            "role": user['role'],
            "company": user['company']
        }, 
        expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer"}

async def get_current_admin(token: str = Depends(oauth2_scheme)):
    """Validates token and returns admin data."""
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get("sub")
        company: str = payload.get("company")
        role: str = payload.get("role")
        if username is None or role is None:
            raise HTTPException(status_code=401, detail="Could not validate credentials")
        return {"username": username, "company": company, "role": role}
    except JWTError:
        raise HTTPException(status_code=401, detail="Could not validate credentials")

# --- [UPDATED] Helper to dynamically build queries ---
def _build_company_query(base_query: str, company_filter: str):
    """Adds a 'WHERE company = :company' clause if a filter is provided."""
    values = {}
    query = base_query
    if company_filter:
        if "WHERE" in base_query.upper():
             query += " AND company = :company"
        else:
             query += " WHERE company = :company"
        values["company"] = company_filter
    return query, values

@app.get("/admin/dashboard/stats")
async def get_dashboard_stats(
    company_filter: Optional[str] = None,
    admin: dict = Depends(get_current_admin)
):
    """Fetches dashboard stats based on admin role and filter."""
    admin_company = admin.get("company")
    # Company admin is locked to their company. Super Admin can use the filter.
    final_company_filter = admin_company or company_filter 

    q_spend, v_spend = _build_company_query("SELECT SUM(total_cost) FROM fuel_requests_log WHERE request_timestamp >= date_trunc('month', CURRENT_DATE)", final_company_filter)
    q_tx, v_tx = _build_company_query("SELECT COUNT(*) FROM fuel_requests_log WHERE request_timestamp >= CURRENT_DATE", final_company_filter)
    q_pr, v_pr = _build_company_query("SELECT COUNT(*) FROM purchase_requests", final_company_filter)
    q_emp, v_emp = _build_company_query("SELECT COUNT(*) FROM employees", final_company_filter)

    try:
        total_spend = await database.fetch_val(query=q_spend, values=v_spend)
        today_tx = await database.fetch_val(query=q_tx, values=v_tx)
        active_prs = await database.fetch_val(query=q_pr, values=v_pr)
        active_emps = await database.fetch_val(query=q_emp, values=v_emp)
        
        return {
            "totalSpend": total_spend or 0,
            "todayTransactions": today_tx or 0,
            "activePRs": active_prs or 0,
            "activeEmployees": active_emps or 0
        }
    except Exception as e:
        print(f"🚨 DB Error fetching stats: {e}")
        raise HTTPException(status_code=500, detail="Error fetching dashboard statistics.")

@app.get("/admin/employees")
async def get_employees(
    company_filter: Optional[str] = None,
    admin: dict = Depends(get_current_admin)
):
    """Fetches employees, filtered by role and optional filter."""
    admin_company = admin.get("company")
    final_company_filter = admin_company or company_filter
    
    query, values = _build_company_query("SELECT * FROM employees", final_company_filter)
    query += " ORDER BY name"
        
    try:
        employees = await database.fetch_all(query=query, values=values)
        return employees or []
    except Exception as e:
        print(f"🚨 DB Error fetching employees: {e}")
        raise HTTPException(status_code=500, detail="Error fetching employee list.")

@app.get("/admin/transactions")
async def get_transactions(
    page: int = 1, 
    limit: int = 10, 
    company_filter: Optional[str] = None,
    admin: dict = Depends(get_current_admin)
):
    """Fetches paginated transactions, filtered by role and optional filter."""
    admin_company = admin.get("company")
    final_company_filter = admin_company or company_filter
    
    count_query, count_values = _build_company_query("SELECT COUNT(*) FROM fuel_requests_log", final_company_filter)
    tx_query, tx_values = _build_company_query("SELECT transaction_id, request_timestamp, employee_id, vendor, quantity, rate, total_cost, company FROM fuel_requests_log", final_company_filter)

    try:
        total_items = await database.fetch_val(query=count_query, values=count_values)
    except Exception as e:
        print(f"🚨 DB Error counting transactions: {e}")
        raise HTTPException(status_code=500, detail="Error counting transactions.")

    if total_items == 0:
        return {"transactions": [], "total_items": 0, "total_pages": 0}

    offset = (page - 1) * limit
    tx_query += " ORDER BY request_timestamp DESC LIMIT :limit OFFSET :offset"
    tx_values["limit"] = limit
    tx_values["offset"] = offset

    try:
        transactions = await database.fetch_all(query=tx_query, values=tx_values)
        return {
            "transactions": transactions,
            "total_items": total_items,
            "total_pages": math.ceil(total_items / limit)
        }
    except Exception as e:
        print(f"🚨 DB Error fetching transactions: {e}")
        raise HTTPException(status_code=500, detail="Error fetching transaction list.")

@app.get("/admin/prs")
async def get_purchase_requests(
    company_filter: Optional[str] = None,
    admin: dict = Depends(get_current_admin)
):
    """Fetches PRs, filtered by role and optional filter."""
    admin_company = admin.get("company")
    final_company_filter = admin_company or company_filter
    
    query, values = _build_company_query("SELECT pr_id, budget, vehicle, company FROM purchase_requests", final_company_filter)
        
    try:
        prs = await database.fetch_all(query=query, values=values)
        pr_list = []
        for pr in prs:
            spent_query, spent_values = _build_company_query("SELECT SUM(total_cost) FROM fuel_requests_log WHERE pr_id = :pr_id", final_company_filter)
            spent_values["pr_id"] = pr['pr_id']

            spent = await database.fetch_val(query=spent_query, values=spent_values)
            pr_data = dict(pr)
            pr_data['spent'] = spent or 0
            pr_data['status'] = 'Open' 
            pr_list.append(pr_data)
        return pr_list
    except Exception as e:
        print(f"🚨 DB Error fetching PRs: {e}")
        raise HTTPException(status_code=500, detail="Error fetching PR list.")

@app.get("/admin/dashboard/recent-activity")
async def get_recent_activity(
    company_filter: Optional[str] = None,
    admin: dict = Depends(get_current_admin)
):
    """Fetches 5 recent transactions, filtered by role and optional filter."""
    admin_company = admin.get("company")
    final_company_filter = admin_company or company_filter
    
    query, values = _build_company_query("""
        SELECT t.request_timestamp, t.employee_id, e.name, t.vendor, t.total_cost
        FROM fuel_requests_log t
        JOIN employees e ON t.employee_id = e.employee_id
    """, final_company_filter)
        
    query += " ORDER BY t.request_timestamp DESC LIMIT 5"
    
    try:
        activity = await database.fetch_all(query=query, values=values)
        return activity or []
    except Exception as e:
        print(f"🚨 DB Error fetching recent activity: {e}")
        raise HTTPException(status_code=500, detail="Error fetching activity.")

@app.get("/admin/dashboard/vendor-spend")
async def get_vendor_spend(
    company_filter: Optional[str] = None,
    admin: dict = Depends(get_current_admin)
):
    """Fetches vendor spend, filtered by role and optional filter."""
    admin_company = admin.get("company")
    final_company_filter = admin_company or company_filter
    
    query, values = _build_company_query("SELECT vendor, SUM(total_cost) as total FROM fuel_requests_log", final_company_filter)
    query += " GROUP BY vendor"
    
    try:
        spend = await database.fetch_all(query=query, values=values)
        return spend or []
    except Exception as e:
        print(f"🚨 DB Error fetching vendor spend: {e}")
        raise HTTPException(status_code=500, detail="Error fetching spend.")
        
@app.get("/admin/dashboard/company-usage")
async def get_company_usage(admin: dict = Depends(get_current_admin)):
    """(Super Admin Only) Fetches total spend grouped by company."""
    if admin.get("role") != "SUPER_ADMIN":
        raise HTTPException(status_code=403, detail="Permission denied")
    query = """
        SELECT company, SUM(total_cost) as total
        FROM fuel_requests_log
        GROUP BY company
        ORDER BY total DESC
    """
    try:
        usage = await database.fetch_all(query=query)
        return usage or []
    except Exception as e:
        print(f"🚨 DB Error fetching company usage: {e}")
        raise HTTPException(status_code=500, detail="Error fetching usage.")

@app.post("/admin/employees")
async def create_employee(employee: EmployeeCreate, admin: dict = Depends(get_current_admin)):
    """Creates a new employee."""
    if admin.get("role") != "COMPANY_ADMIN":
        raise HTTPException(status_code=403, detail="Only Company Admins can create employees.")

    company = admin.get("company")
    query = """
        INSERT INTO employees (employee_id, company, name, aadhaar_last4, dob, pan_first4, card_no, status)
        VALUES (:employee_id, :company, :name, :aadhaar_last4, :dob, :pan_first4, :card_no, 'Active')
    """
    values = employee.model_dump()
    values["company"] = company
    try:
        await database.execute(query=query, values=values)
        return {"success": True, "message": "Employee created successfully."}
    except Exception as e:
        print(f"🚨 DB Error creating employee: {e}")
        raise HTTPException(status_code=500, detail="Error creating employee. ID may already exist.")

@app.post("/admin/prs")
async def create_pr(pr: PRCreate, admin: dict = Depends(get_current_admin)):
    """Creates a new PR."""
    if admin.get("role") != "COMPANY_ADMIN":
        raise HTTPException(status_code=403, detail="Only Company Admins can create PRs.")

    company = admin.get("company")
    query = """
        INSERT INTO purchase_requests (pr_id, company, budget, vehicle)
        VALUES (:pr_id, :company, :budget, :vehicle)
    """
    values = pr.model_dump()
    values["company"] = company
    try:
        await database.execute(query=query, values=values)
        return {"success": True, "message": "PR created successfully."}
    except Exception as e:
        print(f"🚨 DB Error creating PR: {e}")
        raise HTTPException(status_code=500, detail="Error creating PR. ID may already exist.")

@app.put("/admin/employees/{employee_id}")
async def update_employee(employee_id: str, employee: EmployeeUpdate, admin: dict = Depends(get_current_admin)):
    """Updates an employee's details."""
    company = admin.get("company") # Company admin's company
    
    # First, verify this admin is allowed to edit this employee
    get_query = "SELECT company FROM employees WHERE employee_id = :employee_id"
    emp = await database.fetch_one(query=get_query, values={"employee_id": employee_id})
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")
    if company and emp['company'] != company: # If company admin, check they own this employee
        raise HTTPException(status_code=403, detail="Permission denied to edit this employee")

    # Proceed with update
    update_query = """
        UPDATE employees
        SET name = :name, card_no = :card_no, aadhaar_last4 = :aadhaar_last4,
            dob = :dob, pan_first4 = :pan_first4, status = :status
        WHERE employee_id = :employee_id
    """
    values = employee.model_dump()
    values["employee_id"] = employee_id
    
    try:
        await database.execute(query=update_query, values=values)
        return {"success": True, "message": "Employee updated successfully."}
    except Exception as e:
        print(f"🚨 DB Error updating employee: {e}")
        raise HTTPException(status_code=500, detail="Error updating employee.")


# --- [ NEW ENDPOINT FOR CSV IMPORT ] ---
@app.post("/admin/employees/import")
async def import_employees(file: UploadFile = File(...), admin: dict = Depends(get_current_admin)):
    """
    (Company Admin Only) Imports employees from a CSV file.
    Expects CSV columns: employee_id, name, card_no, aadhaar_last4, dob, pan_first4
    """
    if admin.get("role") != "COMPANY_ADMIN":
        raise HTTPException(status_code=403, detail="Only Company Admins can import employees.")
    
    company = admin.get("company")
    
    # Check if it's a CSV file
    if file.content_type != 'text/csv':
        raise HTTPException(status_code=400, detail="Invalid file type. Please upload a CSV.")

    employees_to_add = []
    try:
        # Read the file content
        contents = await file.read()
        decoded_content = contents.decode('utf-8')
        csv_reader = csv.reader(io.StringIO(decoded_content))
        
        # Skip the header row
        header = next(csv_reader, None)
        if not header or len(header) != 6:
                raise HTTPException(status_code=400, detail="Invalid CSV format. Expecting 6 columns.")

        for row in csv_reader:
            if not row: continue # Skip empty rows
            
            # We expect exactly 6 columns
            if len(row) != 6:
                raise HTTPException(status_code=400, detail=f"Invalid row: {row}. All rows must have 6 columns.")
            
            # Create a dict for this employee
            employees_to_add.append({
                "employee_id": row[0],
                "company": company, # Force admin's company
                "name": row[1],
                "card_no": row[2],
                "aadhaar_last4": row[3],
                "dob": row[4],
                "pan_first4": row[5],
                "status": "Active" # Default new employees to Active
            })

    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error reading file: {e}")

    if not employees_to_add:
        return {"success": True, "message": "File was empty. No employees added."}

    # Now, insert all of them in a single database transaction
    query = """
        INSERT INTO employees (employee_id, company, name, card_no, aadhaar_last4, dob, pan_first4, status)
        VALUES (:employee_id, :company, :name, :card_no, :aadhaar_last4, :dob, :pan_first4, :status)
    """
    try:
        async with database.transaction():
            await database.execute_many(query=query, values=employees_to_add)
    except Exception as e:
        print(f"🚨 DB Error importing employees: {e}")
        raise HTTPException(status_code=500, detail=f"Error inserting data. Check for duplicate Employee IDs. {e}")
    
    return {"success": True, "message": f"Successfully imported {len(employees_to_add)} employees."}