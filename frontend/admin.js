document.addEventListener('DOMContentLoaded', () => {

    // --- 1. CONFIGURATION & STATE ---
    const API_BASE_URL = 'http://127.0.0.1:8000'; // Base URL of your FastAPI
    let state = {
        role: null,
        company: null,
        allEmployees: [],
        allPRs: [],
        txState: {
            currentPage: 1,
            totalPages: 1,
            totalItems: 0,
            limit: 10 
        },
        currentEditEmployeeId: null, // For tracking edits
        currentDeactivateEmployee: null // For tracking deactivation
    };

    // --- 2. DOM ELEMENT REFERENCES ---
    const loginPage = document.getElementById('login-page');
    const adminPortal = document.getElementById('admin-portal');
    const loginForm = document.getElementById('login-form');
    const loginError = document.getElementById('login-error');
    const logoutButton = document.getElementById('logout-button');
    const navLinks = document.querySelectorAll('.nav-link');
    const contentPages = document.querySelectorAll('.page');
    const pageTitle = document.querySelector('.top-bar h2');
    const userDisplay = document.getElementById('user-display');
    const superAdminFilter = document.getElementById('super-admin-filter');
    const companyFilterSelect = document.getElementById('company-filter');

    // Dashboard
    const recentActivityBody = document.getElementById('recent-activity-body');
    const vendorSpendList = document.getElementById('vendor-spend-list');
    const companyUsageWidget = document.getElementById('company-usage-widget');
    const companyUsageList = document.getElementById('company-usage-list');

    // Employee Page
    const employeesTableBody = document.getElementById('employees-table-body');
    const employeeSearchInput = document.getElementById('employee-search');

    // Transaction Page
    const txTableBody = document.getElementById('transactions-table-body');
    const txPageInfo = document.getElementById('tx-pagination-info');
    const txPageNext = document.getElementById('tx-page-next');
    const txPagePrev = document.getElementById('tx-page-prev');
    const txPageFirst = document.getElementById('tx-page-first');
    const txPageLast = document.getElementById('tx-page-last');
    
    // PR Page
    const prsTableBody = document.getElementById('prs-table-body');
    const prSearchInput = document.getElementById('pr-search');

    // Modal & Form References
    const addEmployeeModal = document.getElementById('add-employee-modal');
    const addEmployeeForm = document.getElementById('add-employee-form');
    const addEmployeeBtn = document.getElementById('add-employee-btn');
    const employeeFormError = document.getElementById('employee-form-error');

    const addPRModal = document.getElementById('add-pr-modal');
    const addPRForm = document.getElementById('add-pr-form');
    const addPRBtn = document.getElementById('add-pr-btn');
    const prFormError = document.getElementById('pr-form-error');

    const editEmployeeModal = document.getElementById('edit-employee-modal');
    const editEmployeeForm = document.getElementById('edit-employee-form');
    const editEmployeeFormError = document.getElementById('edit-employee-form-error');

    const confirmDeactivateModal = document.getElementById('confirm-deactivate-modal');
    const deactivateEmpName = document.getElementById('deactivate-emp-name');
    const confirmDeactivateBtn = document.getElementById('confirm-deactivate-btn');

    // --- [NEW] Import Modal References ---
    const importEmployeeModal = document.getElementById('import-employee-modal');
    const importEmployeeForm = document.getElementById('import-employee-form');
    const importEmployeeBtn = document.getElementById('import-employee-btn');
    const importFileStatus = document.getElementById('import-form-status');
    // ---

    // Get all modal close buttons
    const modalCloseBtns = document.querySelectorAll('.modal-close');

    // --- 3. HELPER FUNCTIONS ---
    
    function decodeToken(token) {
        try {
            const payload = JSON.parse(atob(token.split('.')[1]));
            return { role: payload.role, company: payload.company };
        } catch (e) {
            console.error("Failed to decode token", e);
            return null;
        }
    }
    
    async function apiRequest(endpoint, method = 'GET', body = null) {
        const token = localStorage.getItem('adminToken');
        if (!token) {
            handleLogout();
            throw new Error("No token found");
        }
        
        const headers = { 'Authorization': `Bearer ${token}` };
        const options = { method, headers };
        
        if (body) {
            headers['Content-Type'] = 'application/json';
            options.body = JSON.stringify(body);
        }
        
        const response = await fetch(`${API_BASE_URL}${endpoint}`, options);
        
        if (response.status === 401) {
            handleLogout();
            throw new Error("Session expired. Please log in again.");
        }
        
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.detail || `Failed to ${method} ${endpoint}`);
        }
        return data;
    }

    // --- 4. CORE APP FUNCTIONS ---

    async function handleLogin(event) {
        event.preventDefault();
        loginError.textContent = '';
        const formData = new URLSearchParams();
        formData.append('username', loginForm.username.value);
        formData.append('password', loginForm.password.value);
        try {
            const response = await fetch(`${API_BASE_URL}/admin/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: formData
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.detail || 'Login failed');
            
            localStorage.setItem('adminToken', data.access_token);
            localStorage.setItem('adminUser', loginForm.username.value);
            showAdminPortal(loginForm.username.value, data.access_token);
        } catch (err) {
            loginError.textContent = err.message;
        }
    }

    function handleLogout() {
        localStorage.removeItem('adminToken');
        localStorage.removeItem('adminUser');
        state = { role: null, company: null, allEmployees: [], allPRs: [], txState: { ...state.txState, currentPage: 1 } };
        document.body.classList.remove('super-admin-view'); // Remove super admin class
        
        adminPortal.style.display = 'none';
        loginPage.style.display = 'flex';
        
        loginPage.classList.remove('hidden');
        adminPortal.classList.add('hidden');
    }

    function showAdminPortal(username, token) {
        const userData = decodeToken(token);
        if (!userData) {
            handleLogout();
            return;
        }
        
        state.role = userData.role;
        state.company = userData.company;

        userDisplay.textContent = `Welcome, ${username} (${state.role})`;
        
        // Super Admin UI Logic
        if (state.role === 'SUPER_ADMIN') {
            document.body.classList.add('super-admin-view');
            superAdminFilter.classList.remove('hidden');
            companyUsageWidget.classList.remove('hidden');
            document.getElementById('stat-title-1').textContent = 'Total Spend (All Companies)';
            document.getElementById('stat-title-2').textContent = 'Transactions Today (All)';
            document.getElementById('stat-title-3').textContent = 'Active PRs (All)';
            document.getElementById('stat-title-4').textContent = 'Active Employees (All)';
        } else {
            document.body.classList.remove('super-admin-view');
            superAdminFilter.classList.add('hidden');
            companyUsageWidget.classList.add('hidden');
            document.getElementById('stat-title-1').textContent = 'Total Spend (This Month)';
            document.getElementById('stat-title-2').textContent = 'Transactions (Today)';
            document.getElementById('stat-title-3').textContent = 'Active PRs';
            document.getElementById('stat-title-4').textContent = 'Active Employees';
        }
        
        loginPage.style.display = 'none';
        adminPortal.style.display = 'flex';
        
        loginPage.classList.add('hidden');
        adminPortal.classList.remove('hidden');
        showPage('dashboard');
    }

    // --- 5. PAGE NAVIGATION & DATA LOADING ---

    function handleNavClick(event) {
        event.preventDefault();
        const pageId = event.target.dataset.page;
        showPage(pageId);
    }

    function showPage(pageId) {
        contentPages.forEach(page => page.classList.add('hidden'));
        navLinks.forEach(link => link.classList.remove('active'));
        const newPage = document.getElementById(`${pageId}-content`);
        if (newPage) newPage.classList.remove('hidden');
        const newLink = document.querySelector(`.nav-link[data-page="${pageId}"]`);
        if (newLink) {
            newLink.classList.add('active');
            pageTitle.textContent = newLink.textContent;
        }
        
        // Load data for the page we just switched to
        if (pageId === 'dashboard') {
            loadDashboardData();
        } else if (pageId === 'employees') {
            loadEmployees(); 
        } else if (pageId === 'transactions') {
            loadTransactions(1);
        } else if (pageId === 'prs') {
            loadPRs();
        }
    }
    
    function getCompanyFilter() {
        return companyFilterSelect.value || null;
    }
    
    async function loadDashboardData() {
        try {
            const companyFilter = getCompanyFilter();
            const filterQuery = companyFilter ? `?company_filter=${companyFilter}` : '';
            
            const fetches = [
                apiRequest(`/admin/dashboard/stats${filterQuery}`),
                apiRequest(`/admin/dashboard/recent-activity${filterQuery}`),
                apiRequest(`/admin/dashboard/vendor-spend${filterQuery}`)
            ];
            
            if (state.role === 'SUPER_ADMIN' && !companyFilter) { // Only show on "All Companies" view
                fetches.push(apiRequest(`/admin/dashboard/company-usage`));
            } else {
                companyUsageWidget.classList.add('hidden');
            }

            const [statsData, activityData, spendData, usageData] = await Promise.all(fetches);

            // Handle stats
            document.getElementById('stat-total-spend').textContent = `₹${statsData.totalSpend.toFixed(2)}`;
            document.getElementById('stat-today-tx').textContent = statsData.todayTransactions;
            document.getElementById('stat-active-prs').textContent = statsData.activePRs;
            document.getElementById('stat-active-emps').textContent = statsData.activeEmployees;

            // Handle Recent Activity
            recentActivityBody.innerHTML = '';
            if (activityData.length > 0) {
                activityData.forEach(tx => {
                    const row = document.createElement('tr');
                    row.innerHTML = `
                        <td>${tx.name}</td>
                        <td>${tx.vendor}</td>
                        <td>₹${tx.total_cost.toFixed(2)}</td>
                    `;
                    recentActivityBody.appendChild(row);
                });
            } else {
                recentActivityBody.innerHTML = '<tr><td colspan="3" style="text-align: center;">No recent activity.</td></tr>';
            }

            // Handle Vendor Spend
            vendorSpendList.innerHTML = '';
            if (spendData.length > 0) {
                spendData.forEach(item => {
                    const li = document.createElement('li');
                    li.innerHTML = `
                        <span>${item.vendor}</span>
                        <strong>₹${item.total.toFixed(2)}</strong>
                    `;
                    vendorSpendList.appendChild(li);
                });
            } else {
                vendorSpendList.innerHTML = '<li>No spending data found.</li>';
            }
            
            // Handle Company Usage (if Super Admin)
            if (state.role === 'SUPER_ADMIN' && usageData) {
                companyUsageWidget.classList.remove('hidden');
                companyUsageList.innerHTML = '';
                if (usageData.length > 0) {
                    usageData.forEach(item => {
                        const li = document.createElement('li');
                        li.innerHTML = `
                            <span>Company ${item.company}</span>
                            <strong>₹${item.total.toFixed(2)}</strong>
                        `;
                        companyUsageList.appendChild(li);
                    });
                } else {
                    companyUsageList.innerHTML = '<li>No company usage data found.</li>';
                }
            }

        } catch (err) {
            console.error('Error loading dashboard:', err);
        }
    }

    // --- Employee Page Functions ---
    async function loadEmployees() {
        employeesTableBody.innerHTML = '<tr><td colspan="7" style="text-align: center;">Loading...</td></tr>';
        try {
            const companyFilter = getCompanyFilter();
            const filterQuery = companyFilter ? `?company_filter=${companyFilter}` : '';
            const data = await apiRequest(`/admin/employees${filterQuery}`);
            state.allEmployees = data; 
            renderEmployeeTable(state.allEmployees);
        } catch (err) {
            console.error('Error loading employees:', err);
            employeesTableBody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: red;">Error loading data.</td></tr>';
        }
    }
    function renderEmployeeTable(employees) {
        employeesTableBody.innerHTML = ''; 
        if (employees.length === 0) {
            employeesTableBody.innerHTML = '<tr><td colspan="7" style="text-align: center;">No employees found.</td></tr>';
            return;
        }
        employees.forEach(emp => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td class="company-col">${emp.company}</td>
                <td>${emp.employee_id}</td>
                <td>${emp.name}</td>
                <td><span class="status-${emp.status}">${emp.status}</span></td>
                <td class="actions-cell">
                    <button class="btn-edit" data-id="${emp.employee_id}">Edit</button>
                    ${emp.status === 'Active' ? 
                        `<button class="btn-danger-outline" data-id="${emp.employee_id}" data-name="${emp.name}">Deactivate</button>` : 
                        `<button class="btn-edit" data-id="${emp.employee_id}">Re-activate</button>`}
                </td>
            `;
            employeesTableBody.appendChild(row);
        });
    }
    function handleEmployeeSearch() {
        const searchTerm = employeeSearchInput.value.toLowerCase();
        const filteredEmployees = state.allEmployees.filter(emp => {
            return emp.name.toLowerCase().includes(searchTerm) || 
                   emp.employee_id.toLowerCase().includes(searchTerm);
        });
        renderEmployeeTable(filteredEmployees);
    }

    // --- Transaction Page Functions ---
    async function loadTransactions(page) {
        state.txState.currentPage = page;
        txTableBody.innerHTML = '<tr><td colspan="8" style="text-align: center;">Loading...</td></tr>';
        try {
            const companyFilter = getCompanyFilter();
            let filterQuery = companyFilter ? `&company_filter=${companyFilter}` : '';
            
            const data = await apiRequest(`/admin/transactions?page=${page}&limit=${state.txState.limit}${filterQuery}`);
            
            state.txState.totalItems = data.total_items;
            state.txState.totalPages = data.total_pages;
            renderTransactionsTable(data.transactions);
            renderTxPagination();
        } catch (err) {
            console.error('Error loading transactions:', err);
            txTableBody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: red;">Error loading data.</td></tr>';
        }
    }
    function renderTransactionsTable(transactions) {
        txTableBody.innerHTML = '';
        if (transactions.length === 0) {
            txTableBody.innerHTML = '<tr><td colspan="8" style="text-align: center;">No transactions found.</td></tr>';
            return;
        }
        transactions.forEach(tx => {
            const row = document.createElement('tr');
            const timestamp = new Date(tx.request_timestamp);
            const formattedDate = timestamp.toLocaleDateString('en-IN');
            const formattedTime = timestamp.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
            row.innerHTML = `
                <td class="company-col">${tx.company}</td>
                <td>${tx.transaction_id}</td>
                <td>${formattedDate} ${formattedTime}</td>
                <td>${tx.employee_id}</td>
                <td>${tx.vendor}</td>
                <td>${tx.quantity} L</td>
                <td>₹${tx.rate.toFixed(2)}</td>
                <td>₹${tx.total_cost.toFixed(2)}</td>
            `;
            txTableBody.appendChild(row);
        });
    }
    function renderTxPagination() {
        const { currentPage, totalPages, totalItems, limit } = state.txState;
        if (totalItems === 0) {
            txPageInfo.textContent = "Showing 0 of 0 results";
        } else {
            const start = (currentPage - 1) * limit + 1;
            const end = Math.min(start + limit - 1, totalItems);
            txPageInfo.textContent = `Showing ${start}-${end} of ${totalItems} results`;
        }
        txPageFirst.disabled = currentPage === 1;
        txPagePrev.disabled = currentPage === 1;
        txPageNext.disabled = currentPage === totalPages;
        txPageLast.disabled = currentPage === totalPages;
    }
    
    // --- PR Page Functions ---
    async function loadPRs() {
        prsTableBody.innerHTML = '<tr><td colspan="6" style="text-align: center;">Loading...</td></tr>';
        try {
            const companyFilter = getCompanyFilter();
            const filterQuery = companyFilter ? `?company_filter=${companyFilter}` : '';
            const data = await apiRequest(`/admin/prs${filterQuery}`);
            state.allPRs = data; 
            renderPRTable(state.allPRs);
        } catch (err) {
            console.error('Error loading PRs:', err);
            prsTableBody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: red;">Error loading data.</td></tr>';
        }
    }
    function renderPRTable(prs) {
        prsTableBody.innerHTML = ''; 
        if (prs.length === 0) {
            prsTableBody.innerHTML = '<tr><td colspan="6" style="text-align: center;">No PRs found.</td></tr>';
            return;
        }
        prs.forEach(pr => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td class="company-col">${pr.company}</td>
                <td>${pr.pr_id}</td>
                <td>${pr.vehicle || 'N/A'}</td>
                <td>₹${pr.budget.toFixed(2)}</td>
                <td>₹${pr.spent.toFixed(2)}</td>
                <td><span class="status-open">${pr.status}</span></td>
            `;
            prsTableBody.appendChild(row);
        });
    }
    function handlePRSearch() {
        const searchTerm = prSearchInput.value.toLowerCase();
        const filteredPRs = state.allPRs.filter(pr => {
            return pr.pr_id.toLowerCase().includes(searchTerm) || 
                   (pr.vehicle && pr.vehicle.toLowerCase().includes(searchTerm));
        });
        renderPRTable(filteredPRs);
    }
    
    // --- Modal & Form Submission Functions ---
    async function handleAddEmployee(e) {
        e.preventDefault();
        employeeFormError.textContent = '';
        const employee = {
            employee_id: document.getElementById('new-emp-id').value,
            name: document.getElementById('new-emp-name').value,
            card_no: document.getElementById('new-emp-card').value,
            aadhaar_last4: document.getElementById('new-emp-aadhaar').value,
            dob: document.getElementById('new-emp-dob').value,
            pan_first4: document.getElementById('new-emp-pan').value,
        };
        try {
            await apiRequest('/admin/employees', 'POST', employee);
            addEmployeeModal.classList.add('hidden');
            addEmployeeForm.reset();
            loadEmployees(); // Refresh the employee list
        } catch (err) {
            employeeFormError.textContent = err.message;
        }
    }

    async function handleAddPR(e) {
        e.preventDefault();
        prFormError.textContent = '';
        const pr = {
            pr_id: document.getElementById('new-pr-id').value,
            budget: parseFloat(document.getElementById('new-pr-budget').value),
            vehicle: document.getElementById('new-pr-vehicle').value || null
        };
        try {
            await apiRequest('/admin/prs', 'POST', pr);
            addPRModal.classList.add('hidden');
            addPRForm.reset();
            loadPRs(); // Refresh the PR list
        } catch (err) {
            prFormError.textContent = err.message;
        }
    }
    
    function openEditEmployeeModal(employee) {
        state.currentEditEmployeeId = employee.employee_id;
        document.getElementById('edit-emp-id').value = employee.employee_id;
        document.getElementById('edit-emp-name').value = employee.name;
        document.getElementById('edit-emp-card').value = employee.card_no;
        document.getElementById('edit-emp-aadhaar').value = employee.aadhaar_last4;
        document.getElementById('edit-emp-dob').value = employee.dob;
        document.getElementById('edit-emp-pan').value = employee.pan_first4;
        document.getElementById('edit-emp-status').value = employee.status;
        editEmployeeModal.classList.remove('hidden');
    }
    
    async function handleEditEmployee(e) {
        e.preventDefault();
        editEmployeeFormError.textContent = '';
        const employeeId = state.currentEditEmployeeId;
        const employee = {
            name: document.getElementById('edit-emp-name').value,
            card_no: document.getElementById('edit-emp-card').value,
            aadhaar_last4: document.getElementById('edit-emp-aadhaar').value,
            dob: document.getElementById('edit-emp-dob').value,
            pan_first4: document.getElementById('edit-emp-pan').value,
            status: document.getElementById('edit-emp-status').value
        };
        try {
            await apiRequest(`/admin/employees/${employeeId}`, 'PUT', employee);
            editEmployeeModal.classList.add('hidden');
            editEmployeeForm.reset();
            loadEmployees(); // Refresh the list
        } catch (err) {
            editEmployeeFormError.textContent = err.message;
        }
    }
    
    function openDeactivateModal(employee) {
        state.currentDeactivateEmployee = employee;
        deactivateEmpName.textContent = employee.name;
        confirmDeactivateModal.classList.remove('hidden');
    }
    
    async function handleDeactivateConfirm() {
        const employee = state.currentDeactivateEmployee;
        // Create an update object to ONLY change the status
        const employeeUpdate = {
            name: employee.name,
            card_no: employee.card_no,
            aadhaar_last4: employee.aadhaar_last4,
            dob: employee.dob,
            pan_first4: employee.pan_first4,
            status: 'Inactive'
        };
        try {
            await apiRequest(`/admin/employees/${employee.employee_id}`, 'PUT', employeeUpdate);
            confirmDeactivateModal.classList.add('hidden');
            loadEmployees(); // Refresh the list
        } catch (err) {
            console.error("Failed to deactivate", err);
        }
    }

    // --- [NEW] Import Employee Function ---
    async function handleImportEmployees(e) {
        e.preventDefault();
        importFileStatus.textContent = 'Uploading, please wait...';
        importFileStatus.style.color = '#333';
        
        const token = localStorage.getItem('adminToken');
        const fileInput = document.getElementById('import-file');
        const file = fileInput.files[0];

        if (!file) {
            importFileStatus.textContent = 'Please select a file.';
            return;
        }

        const formData = new FormData();
        formData.append("file", file);

        try {
            // Note: We use fetch directly, not apiRequest, because FormData is different from JSON
            const response = await fetch(`${API_BASE_URL}/admin/employees/import`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`
                    // Do NOT set 'Content-Type'. The browser sets it for FormData.
                },
                body: formData
            });

            const data = await response.json();
            
            if (!response.ok) {
                throw new Error(data.detail || 'Failed to import file');
            }

            importFileStatus.style.color = 'green';
            importFileStatus.textContent = data.message;
            importEmployeeForm.reset();
            
            // Wait 2 seconds, then close modal and refresh list
            setTimeout(() => {
                importEmployeeModal.classList.add('hidden');
                importFileStatus.textContent = '';
                importFileStatus.style.color = '#333';
                loadEmployees(); // Refresh the employee list
            }, 2000);

        } catch (err) {
            importFileStatus.style.color = 'red';
            importFileStatus.textContent = err.message;
        }
    }
    
    // --- 6. EVENT LISTENERS ---
    
    function checkLoginStatus() {
        const token = localStorage.getItem('adminToken');
        const user = localStorage.getItem('adminUser');
        if (token && user) {
            showAdminPortal(user, token);
        } else {
            loginPage.classList.remove('hidden');
            adminPortal.classList.add('hidden');
        }
    }

    loginForm.addEventListener('submit', handleLogin);
    logoutButton.addEventListener('click', handleLogout);
    navLinks.forEach(link => {
        link.addEventListener('click', handleNavClick);
    });
    employeeSearchInput.addEventListener('keyup', handleEmployeeSearch);
    prSearchInput.addEventListener('keyup', handlePRSearch);
    
    // Super Admin Filter
    companyFilterSelect.addEventListener('change', () => {
        // When filter changes, reload data for the current page
        const currentPageId = document.querySelector('.nav-link.active').dataset.page;
        showPage(currentPageId);
    });
    
    // Transaction Pagination
    txPageNext.addEventListener('click', () => loadTransactions(state.txState.currentPage + 1));
    txPagePrev.addEventListener('click', () => loadTransactions(state.txState.currentPage - 1));
    txPageFirst.addEventListener('click', () => loadTransactions(1));
    txPageLast.addEventListener('click', () => loadTransactions(state.txState.totalPages));
    
    // Modal Listeners
    addEmployeeBtn.addEventListener('click', () => addEmployeeModal.classList.remove('hidden'));
    addEmployeeForm.addEventListener('submit', handleAddEmployee);
    
    addPRBtn.addEventListener('click', () => addPRModal.classList.remove('hidden'));
    addPRForm.addEventListener('submit', handleAddPR);
    
    editEmployeeForm.addEventListener('submit', handleEditEmployee);
    confirmDeactivateBtn.addEventListener('click', handleDeactivateConfirm);
    
    // --- [NEW] Import Modal Listeners ---
    importEmployeeBtn.addEventListener('click', () => importEmployeeModal.classList.remove('hidden'));
    importEmployeeForm.addEventListener('submit', handleImportEmployees);
    // ---

    // Generic "close" button for all modals
    modalCloseBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            const modalId = e.target.dataset.modal;
            document.getElementById(modalId).classList.add('hidden');
        });
    });
    
    // Event Delegation for Edit/Deactivate buttons
    employeesTableBody.addEventListener('click', (e) => {
        const btn = e.target;
        const id = btn.dataset.id;
        if (!id) return; // Didn't click a button
        
        // Find the full employee object from our cached list
        const employee = state.allEmployees.find(emp => emp.employee_id === id);
        if (!employee) return;
        
        if (btn.classList.contains('btn-edit')) {
            openEditEmployeeModal(employee);
        } else if (btn.classList.contains('btn-danger-outline')) {
            openDeactivateModal(employee);
        }
    });
    
    // --- 7. INITIALIZATION ---
    checkLoginStatus(); 
});