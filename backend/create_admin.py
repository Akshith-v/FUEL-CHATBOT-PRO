import asyncio
from databases import Database
from passlib.context import CryptContext
import getpass

# --- 1. CONFIGURATION ---
DATABASE_URL = "postgresql+asyncpg://akshith:1234@localhost:5432/ak1" # Use your actual details
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

async def create_new_admin():
    print("--- Admin User Creation Tool ---")
    
    # --- 2. GET USER DETAILS ---
    try:
        username = input("Enter new username (e.g., manager-m): ").strip()
        password = getpass.getpass("Enter new password (e.g., pass1): ").strip()
        role = input("Enter role (COMPANY_ADMIN or SUPER_ADMIN): ").strip().upper()
        
        company = None
        if role == "COMPANY_ADMIN":
            company = input("Enter company code (e.g., M): ").strip().upper()
        
        if not username or not password or not role:
            print("\n🚨 Error: Username, password, and role cannot be empty.")
            return

    except KeyboardInterrupt:
        print("\nCancelled.")
        return

    # --- 3. HASH THE PASSWORD ---
    try:
        hashed_password = pwd_context.hash(password)
        print(f"\n✅ Password hashed successfully.")
    except Exception as e:
        print(f"\n🚨 Error hashing password: {e}")
        return

    # --- 4. CONNECT TO DB AND INSERT ---
    database = Database(DATABASE_URL)
    try:
        await database.connect()
        print(f"✅ Connected to database.")

        query = """
            INSERT INTO admins (username, hashed_password, role, company)
            VALUES (:username, :hashed_password, :role, :company)
        """
        values = {
            "username": username,
            "hashed_password": hashed_password,
            "role": role,
            "company": company
        }
        
        await database.execute(query=query, values=values)
        print(f"\n🎉 SUCCESS! Admin user '{username}' was created.")

    except Exception as e:
        print(f"\n🚨 DATABASE ERROR: {e}")
        print("Please check your DATABASE_URL or if the user already exists.")
    finally:
        await database.disconnect()
        print("❌ Database connection closed.")


if __name__ == "__main__":
    asyncio.run(create_new_admin())