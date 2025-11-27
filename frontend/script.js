// --- 1. CONFIGURATION & STATE ---
const API_BASE_URL = 'http://127.0.0.1:8000/api';
const state = { currentStep: 'initial_load', company: null, employee_id: null, name: null, fuel_request: {} };

// --- 2. DOM ELEMENT REFERENCES ---
const chatContainer = document.getElementById('chat-window'), chatForm = document.getElementById('chat-form'), userInput = document.getElementById('user-input'), sendBtn = document.getElementById('send-btn'), buttonContainer = document.getElementById('button-container'), typingIndicator = document.getElementById('typing-indicator');

// --- 3. UI UTILITY FUNCTIONS ---
function botThink(duration = 800) { typingIndicator.innerHTML = `<div class="flex items-center space-x-2"><div class="bg-gray-200 rounded-lg p-3 bot-typing"><div class="dot"></div><div class="dot"></div><div class="dot"></div></div></div>`; typingIndicator.style.display = 'block'; chatContainer.scrollTop = chatContainer.scrollHeight; return new Promise(resolve => setTimeout(() => { typingIndicator.style.display = 'none'; resolve(); }, duration)); }
function addMessage(text, sender = 'bot') { const messageWrapper = document.createElement('div'); messageWrapper.className = `flex w-full`; const bubbleClass = sender === 'user' ? 'chat-bubble-user' : 'chat-bubble-bot'; messageWrapper.innerHTML = `<div class="chat-bubble ${bubbleClass}">${text}</div>`; chatContainer.appendChild(messageWrapper); chatContainer.scrollTop = chatContainer.scrollHeight; }
function displayButtons(buttons) { buttonContainer.innerHTML = ''; buttons.forEach(btnInfo => { const button = document.createElement('button'); button.textContent = btnInfo.label; button.className = 'bg-teal-100 text-teal-800 font-semibold py-2 px-4 rounded-full hover:bg-teal-200 transition-colors'; button.dataset.action = btnInfo.action; button.dataset.value = btnInfo.value; buttonContainer.appendChild(button); }); }
function toggleInput(enabled = true, placeholder = "Type a message...") { userInput.disabled = !enabled; sendBtn.disabled = !enabled; userInput.placeholder = placeholder; if (enabled) userInput.focus(); }

// --- 4. HYBRID VERIFICATION FLOW ---
async function startChat() {
    Object.assign(state, { currentStep: 'awaiting_employee_id', company: null, employee_id: null, name: null, fuel_request: {} });
    await botThink(500);
    addMessage("Hello! Welcome to the Automated Fuel Expense Portal.");
    await botThink();
    addMessage("To begin, please provide your Employee ID.");
    toggleInput(true, "Enter your Employee ID...");
}

async function handleEmployeeIdLookup(employeeId) {
    toggleInput(false, "Looking up your ID...");
    state.employee_id = employeeId; 
    try {
        const response = await fetch(`${API_BASE_URL}/find_employee_by_id`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employee_id: employeeId })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.detail);
        state.company = result.company; 
        state.name = result.name; // Store name
        await botThink();
        // More professional welcome message
        addMessage(`Welcome to Company ${state.company} Fuel Services, <b>${state.name}</b>.`); 
        await botThink();
        handleVerification(1); // Proceed to factor choice
    } catch (err) {
        await botThink();
        addMessage(`⚠️ Error: ${err.message}. Please check your Employee ID and try again.`);
        await botThink(1500);
        startChat(); 
    }
}

async function handleVerification(step, value) {
    // Step 1: Show the 3 factor choices
    if (step === 1) { 
        state.currentStep = 'awaiting_factor_choice';
        await botThink();
        addMessage("For verification, please choose ONE option:");
        displayButtons([
            { label: 'Last 4 Digits of Aadhaar', action: 'select_factor', value: 'aadhaar' },
            { label: 'Date of Birth', action: 'select_factor', value: 'dob' },
            { label: 'First 4 Digits of PAN', action: 'select_factor', value: 'pan' } 
        ]);
        toggleInput(false, "Select an option above");
    } 
    // Step 2: Ask for the VALUE of the chosen factor
    else if (step === 2) {
        state.currentStep = 'awaiting_factor_value'; 
        await botThink();
        if (value === 'aadhaar') { addMessage("Please enter the last 4 digits of your Aadhaar card."); toggleInput(true, "Enter 4 digits..."); }
        else if (value === 'dob') { addMessage("Please enter your Date of Birth in DD-MM-YYYY format."); toggleInput(true, "Enter DD-MM-YYYY..."); }
        else if (value === 'pan') { addMessage("Please enter the first 4 characters of your PAN card."); toggleInput(true, "Enter 4 characters..."); }
    } 
    // Step 3: User entered the factor value, NOW ask for the Fake OTP
    else if (step === 3) {
        // We accept the value entered by the user without checking it 
        state.currentStep = 'awaiting_fake_otp';
        await botThink();
        addMessage("Okay. For the final step, please enter the 4-digit OTP sent to your registered number.");
        toggleInput(true, "Enter 4-digit OTP...");
    } 
    // Step 4: Submit the Fake OTP
    else if (step === 4) {
        toggleInput(false, "Verifying OTP...");
        const payload = { 
            company: state.company, 
            employee_id: state.employee_id, 
            otp: value // Send the entered digits
        };
        try {
            const response = await fetch(`${API_BASE_URL}/verify_fake_otp`, { 
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) 
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.detail); 
            
            await botThink();
            addMessage(`✅ Welcome, <b>${result.name}</b>! Verification successful.`); 
            showMainMenu(); 
        } catch (err) {
            await botThink();
            if (err.message.includes("format")) {
                 addMessage(`⚠️ ${err.message}. Please try again.`); 
                 state.currentStep = 'awaiting_fake_otp'; // Let them retry OTP
                 toggleInput(true, "Enter 4-digit OTP...");
            } else {
                addMessage(`⚠️ Verification Failed: ${err.message}. Please restart.`); 
                await botThink(2000); 
                startChat();
            }
        }
    }
}

async function showMainMenu() { 
    state.currentStep = 'main_menu'; 
    await botThink(); 
    addMessage(`You are now authorized to request fuel.`); 
    displayButtons([ { label: 'Request Fuel', action: 'fuel_request' }, { label: 'Logout', action: 'logout' } ]);
    toggleInput(false, "Select an option");
}

async function handleFuelRequest(step, value) {
    // ... (Fuel Request logic remains exactly the same as the previous version) ...
    if (step === 1) {
        state.currentStep = 'fuel_pr_id'; state.fuel_request = {}; await botThink();
        addMessage("Please provide your PR ID."); toggleInput(true, "Enter PR ID...");
    } else if (step === 2) {
        state.fuel_request.pr_id = value; state.currentStep = 'fuel_vendor'; await botThink();
        addMessage("Please select your required Vendor.");
        displayButtons([ { label: 'BPCL', action: 'fuel_vendor', value: 'BPCL' }, { label: 'IOCL', action: 'fuel_vendor', value: 'IOCL' }, { label: 'HPCL', action: 'fuel_vendor', value: 'HPCL' } ]);
    } else if (step === 3) {
        state.fuel_request.vendor = value; state.currentStep = 'fuel_quantity'; await botThink();
        addMessage("Please provide the fuel quantity in litres."); toggleInput(true, "Enter quantity (e.g., 10)...");
    } else if (step === 4) {
        state.fuel_request.quantity = parseFloat(value); state.currentStep = 'fuel_rate'; await botThink();
        addMessage("Please provide the rate now in Indian rupees."); toggleInput(true, "Enter rate per litre (e.g., 92)...");
    } else if (step === 5) {
        state.fuel_request.rate = parseFloat(value); toggleInput(false, "Processing your request...");
        const payload = { company: state.company, employee_id: state.employee_id, ...state.fuel_request };
        try {
            const response = await fetch(`${API_BASE_URL}/submit_fuel_request`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
            const result = await response.json();
            if (!response.ok) throw new Error(result.detail);
            await botThink();
            let summaryHTML = `<b>${result.message}</b><br><br>`;
            for (const [key, val] of Object.entries(result.summary)) { summaryHTML += `<b>${key}:</b> ${val}<br>`; }
            addMessage(summaryHTML);
            await botThink(3000); addMessage("Wishing you a smooth and safe journey ahead."); await botThink(2000); startChat();
        } catch (err) {
            await botThink(); addMessage(`⚠️ Request Failed: ${err.message}. Please restart.`); await botThink(2000); startChat();
        }
    }
}

// --- 5. EVENT LISTENERS & INITIALIZATION ---
function handleUserSend() {
    const text = userInput.value.trim(); if (!text) return; addMessage(text, 'user'); userInput.value = '';
    // Route first input to ID lookup
    if (state.currentStep === 'awaiting_employee_id') handleEmployeeIdLookup(text); 
    // Route input after factor choice to ask for OTP
    else if (state.currentStep === 'awaiting_factor_value') handleVerification(3, text); // Step 3 now asks for OTP
    // Route OTP input to final fake verification
    else if (state.currentStep === 'awaiting_fake_otp') handleVerification(4, text); // Step 4 now submits OTP
    // Fuel request steps
    else if (state.currentStep === 'fuel_pr_id') handleFuelRequest(2, text);
    else if (state.currentStep === 'fuel_quantity') handleFuelRequest(4, text); 
    else if (state.currentStep === 'fuel_rate') handleFuelRequest(5, text); 
}
function handleButtonAction(e) {
    const { action, value } = e.target.dataset; addMessage(e.target.textContent, 'user'); displayButtons([]);
    // Only action is selecting the factor type
    if (action === 'select_factor') {
        handleVerification(2, value); // Step 2 now asks for the VALUE of the chosen factor
    }
    // Fuel request / Logout remain
    else if (action === 'fuel_request') { handleFuelRequest(1); }
    else if (action === 'fuel_vendor') { handleFuelRequest(3, value); }
    else if (action === 'logout') startChat();
}
buttonContainer.addEventListener('click', (e) => { if (e.target.tagName === 'BUTTON') handleButtonAction(e); });
chatForm.addEventListener('submit', (e) => { e.preventDefault(); handleUserSend(); });

startChat(); // Start the new flow