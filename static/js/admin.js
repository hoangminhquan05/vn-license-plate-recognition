document.addEventListener('DOMContentLoaded', function () {
    // Current Path checking
    const path = window.location.pathname;

    if (path.includes('/admin/login')) {
        initLoginPage();
    } else if (path === '/admin' || path === '/admin/') {
        initDashboardPage();
    }
});

// Cache variables for filtering & pagination
let allDetections = [];
let vehicleChart = null;
let frequencyChart = null;
let currentPage = 1;
const rowsPerPage = 10;

// ==========================================================================
/* ADMIN LOGIN INTERACTIVE LOGIC */
// ==========================================================================
function initLoginPage() {
    const loginForm = document.getElementById('login-form');
    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');
    const loginBtn = document.getElementById('login-btn');
    const errorAlert = document.getElementById('error-alert');
    const errorMsg = document.getElementById('error-msg');
    const successAlert = document.getElementById('success-alert');

    loginForm.addEventListener('submit', function (e) {
        e.preventDefault();

        // Hide alerts
        errorAlert.classList.add('hidden');
        successAlert.classList.add('hidden');

        // Add loading state
        loginBtn.disabled = true;
        const origBtnContent = loginBtn.innerHTML;
        loginBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang xác thực...';

        const loginData = {
            username: usernameInput.value.trim(),
            password: passwordInput.value
        };

        fetch('/admin/api/login', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(loginData)
        })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    successAlert.classList.remove('hidden');
                    setTimeout(() => {
                        window.location.href = '/admin/';
                    }, 1500);
                } else {
                    errorMsg.textContent = data.message || 'Tên đăng nhập hoặc mật khẩu sai!';
                    errorAlert.classList.remove('hidden');
                    loginBtn.disabled = false;
                    loginBtn.innerHTML = origBtnContent;
                }
            })
            .catch(err => {
                console.error('Login error:', err);
                errorMsg.textContent = 'Lỗi hệ thống kết nối mạng! Vui lòng thử lại.';
                errorAlert.classList.remove('hidden');
                loginBtn.disabled = false;
                loginBtn.innerHTML = origBtnContent;
            });
    });
}

// ==========================================================================
/* ADMIN DASHBOARD LOGIC */
// ==========================================================================
function initDashboardPage() {
    const logoutBtn = document.getElementById('logout-btn');
    const searchInput = document.getElementById('search-plate');
    const filterButtons = document.querySelectorAll('.filter-btn');
    const lightbox = document.getElementById('image-lightbox');
    const lightboxImg = document.getElementById('lightbox-img');
    const lightboxClose = document.getElementById('lightbox-close-btn');

    // Fetch stats and history on load
    fetchStatsAndHistory();

    // Logout click handler
    logoutBtn.addEventListener('click', function () {
        if (confirm('Bạn có chắc chắn muốn đăng xuất khỏi hệ thống quản trị?')) {
            fetch('/admin/api/logout', {
                method: 'POST'
            })
                .then(res => res.json())
                .then(data => {
                    if (data.success) {
                        window.location.href = '/admin/login';
                    }
                })
                .catch(err => console.error('Logout error:', err));
        }
    });

    // Live search input filtering
    searchInput.addEventListener('input', function () {
        currentPage = 1; // Reset to page 1 on typing search
        filterAndRenderTable();
    });

    // Quick filter button listeners
    filterButtons.forEach(btn => {
        btn.addEventListener('click', function () {
            // Remove active class from all
            filterButtons.forEach(b => b.classList.remove('active'));
            // Add active class to clicked
            this.classList.add('active');

            currentPage = 1; // Reset to page 1 on category change

            // Filter and render table
            filterAndRenderTable();
        });
    });

    // Lightbox modal close handlers
    lightboxClose.addEventListener('click', function () {
        lightbox.classList.add('hidden');
    });

    lightbox.addEventListener('click', function (e) {
        if (e.target === lightbox) {
            lightbox.classList.add('hidden');
        }
    });

    // ESC key close lightbox
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            lightbox.classList.add('hidden');
        }
    });

    // ==========================================================
    // Dynamic Time Filter Panel Interaction
    // ==========================================================
    const timeTabs = document.querySelectorAll('.time-tab');
    const timeInputGroups = document.querySelectorAll('.time-input-group');
    const inputDay = document.getElementById('filter-input-day');
    const inputStart = document.getElementById('filter-input-start');
    const inputEnd = document.getElementById('filter-input-end');
    const inputMonth = document.getElementById('filter-input-month');
    const applyFilterBtn = document.getElementById('apply-time-filter');
    const resetFilterBtn = document.getElementById('reset-time-filter');

    // Store current active time mode
    let currentTimeMode = 'today';

    // Set default dates to today for convenience (in local timezone)
    const localDate = new Date();
    const localYear = localDate.getFullYear();
    const localMonth = String(localDate.getMonth() + 1).padStart(2, '0');
    const localDay = String(localDate.getDate()).padStart(2, '0');
    const todayStr = `${localYear}-${localMonth}-${localDay}`;
    const currentMonthStr = `${localYear}-${localMonth}`; // YYYY-MM

    if (inputDay) inputDay.value = todayStr;
    if (inputStart) inputStart.value = todayStr;
    if (inputEnd) inputEnd.value = todayStr;
    if (inputMonth) inputMonth.value = currentMonthStr;

    // Handle tab switching
    timeTabs.forEach(tab => {
        tab.addEventListener('click', function () {
            // Remove active from all tabs
            timeTabs.forEach(t => t.classList.remove('active'));
            this.classList.add('active');

            const mode = this.getAttribute('data-time-mode');
            currentTimeMode = mode;

            // Hide all input groups first
            timeInputGroups.forEach(group => group.classList.add('hidden'));

            // Show the appropriate group based on mode
            if (mode === 'day') {
                const groupDay = document.getElementById('group-day');
                if (groupDay) groupDay.classList.remove('hidden');
            } else if (mode === 'range') {
                const groupRange = document.getElementById('group-range');
                if (groupRange) groupRange.classList.remove('hidden');
            } else if (mode === 'month') {
                const groupMonth = document.getElementById('group-month');
                if (groupMonth) groupMonth.classList.remove('hidden');
            }

            // Auto-apply filters when switching to Today or All Time
            if (mode === 'today' || mode === 'all') {
                executeTimeFilter();
            }
        });
    });

    // Handle Apply Filter click
    if (applyFilterBtn) {
        applyFilterBtn.addEventListener('click', function () {
            executeTimeFilter();
        });
    }

    // Handle Reset Filter click
    if (resetFilterBtn) {
        resetFilterBtn.addEventListener('click', function () {
            // Reset to Today tab
            timeTabs.forEach(t => t.classList.remove('active'));
            const todayTab = document.querySelector('.time-tab[data-time-mode="today"]');
            if (todayTab) todayTab.classList.add('active');
            currentTimeMode = 'today';

            // Hide all input groups
            timeInputGroups.forEach(group => group.classList.add('hidden'));

            // Reset input values
            if (inputDay) inputDay.value = todayStr;
            if (inputStart) inputStart.value = todayStr;
            if (inputEnd) inputEnd.value = todayStr;
            if (inputMonth) inputMonth.value = currentMonthStr;

            // Execute reset
            executeTimeFilter();
        });
    }

    // Main logic to construct URL parameters and trigger fetch
    function executeTimeFilter() {
        let params = '';

        if (currentTimeMode === 'today') {
            params = '?date=' + todayStr;
        } else if (currentTimeMode === 'day') {
            const val = inputDay.value;
            if (!val) {
                alert('Vui lòng chọn ngày!');
                return;
            }
            params = '?date=' + val;
        } else if (currentTimeMode === 'range') {
            const startVal = inputStart.value;
            const endVal = inputEnd.value;
            if (!startVal || !endVal) {
                alert('Vui lòng chọn đầy đủ ngày bắt đầu và kết thúc!');
                return;
            }
            if (new Date(startVal) > new Date(endVal)) {
                alert('Ngày bắt đầu không thể lớn hơn ngày kết thúc!');
                return;
            }
            params = `?start_date=${startVal}&end_date=${endVal}`;
        } else if (currentTimeMode === 'month') {
            const val = inputMonth.value; // YYYY-MM
            if (!val) {
                alert('Vui lòng chọn tháng!');
                return;
            }
            params = '?month=' + val;
        } else if (currentTimeMode === 'all') {
            params = '?all_time=true';
        }

        // Call the fetch stats with the filters
        fetchStatsAndHistory(params);
    }
}

/* Fetch data and update widgets with date filters */
function fetchStatsAndHistory(queryParams = '') {
    const tableBody = document.getElementById('history-table-body');

    // Show spinner in table while fetching
    if (tableBody) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="loading-td">
                    <div class="spinner-small"></div> Đang tải lịch sử nhận diện...
                </td>
            </tr>
        `;
    }

    fetch('/admin/api/stats' + queryParams)
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                // 1. Update Stats Cards
                document.getElementById('stat-total-today').textContent = data.stats.total || 0;
                document.getElementById('stat-motorbike-today').textContent = data.stats.motorbike || 0;
                document.getElementById('stat-car-today').textContent = data.stats.car || 0;
                document.getElementById('stat-other-today').textContent = data.stats.other || 0;

                // 2. Show Demo Mode Warning if no real DB
                const demoBadge = document.getElementById('demo-mode-badge');
                if (data.is_demo) {
                    if (demoBadge) demoBadge.classList.remove('hidden');
                } else {
                    if (demoBadge) demoBadge.classList.add('hidden');
                }

                // 3. Save to cache for local filter/search
                allDetections = data.history || [];
                currentPage = 1; // Reset to first page on new fetch

                // 4. Render table
                filterAndRenderTable();

                // 5. Update/draw statistics charts
                updateCharts(data.stats, data.history);
            } else {
                if (tableBody) {
                    tableBody.innerHTML = `<tr><td colspan="7" style="color: var(--color-danger); text-align: center; padding: 30px;">
                    <i class="fa-solid fa-triangle-exclamation"></i> Lỗi: ${data.message || 'Không thể lấy dữ liệu!'}</td></tr>`;
                }
            }
        })
        .catch(err => {
            console.error('Fetch stats error:', err);
            if (tableBody) {
                tableBody.innerHTML = `<tr><td colspan="7" style="color: var(--color-danger); text-align: center; padding: 30px;">
                <i class="fa-solid fa-triangle-exclamation"></i> Lỗi kết nối máy chủ backend!</td></tr>`;
            }
        });
}

/* Live filtering by Search query & Quick filter categories with pagination */
function filterAndRenderTable() {
    const tableBody = document.getElementById('history-table-body');
    const emptyState = document.getElementById('empty-state');
    const searchInput = document.getElementById('search-plate');
    const query = searchInput.value.toLowerCase().replace(/[^a-z0-9]/g, ''); // alphanumeric only

    // Get active filter
    const activeBtn = document.querySelector('.filter-btn.active');
    const filterType = activeBtn ? activeBtn.getAttribute('data-filter-type') : null;
    const filterSource = activeBtn ? activeBtn.getAttribute('data-filter-source') : null;

    // Perform filter
    const filtered = allDetections.filter(item => {
        // Search filter (compare alphanumeric only)
        const plateClean = item.plate.toLowerCase().replace(/[^a-z0-9]/g, '');
        const matchSearch = plateClean.includes(query);

        // Type filter
        let matchType = true;
        if (filterType) {
            matchType = item.vehicle_type === filterType;
        }

        // Source filter
        let matchSource = true;
        if (filterSource) {
            matchSource = item.source_type === filterSource;
        }

        return matchSearch && matchType && matchSource;
    });

    // Render filtered rows with Pagination
    tableBody.innerHTML = '';
    const paginationControls = document.getElementById('pagination-controls');
    if (paginationControls) paginationControls.innerHTML = '';

    if (filtered.length === 0) {
        if (emptyState) emptyState.classList.remove('hidden');
        return;
    }

    if (emptyState) emptyState.classList.add('hidden');

    // Pagination calculations
    const totalPages = Math.ceil(filtered.length / rowsPerPage);
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const start = (currentPage - 1) * rowsPerPage;
    const end = start + rowsPerPage;
    const paginatedItems = filtered.slice(start, end);

    paginatedItems.forEach((item, index) => {
        const tr = document.createElement('tr');

        // 1. STT Column (Global index)
        const tdIndex = document.createElement('td');
        tdIndex.textContent = start + index + 1;
        tr.appendChild(tdIndex);

        // 2. Vehicle Type Badge
        const tdType = document.createElement('td');
        const typeBadge = document.createElement('span');
        typeBadge.className = 'badge';

        if (item.vehicle_type === 'Xe máy') {
            typeBadge.classList.add('badge-motorbike');
            typeBadge.innerHTML = 'Xe máy';
        } else if (item.vehicle_type === 'Ô tô') {
            typeBadge.classList.add('badge-car');
            typeBadge.innerHTML = 'Ô tô';
        } else if (item.vehicle_type === 'Xe tải') {
            typeBadge.classList.add('badge-truck');
            typeBadge.innerHTML = 'Xe tải';
        } else {
            typeBadge.classList.add('badge-unknown');
            typeBadge.innerHTML = item.vehicle_type;
        }
        tdType.appendChild(typeBadge);
        tr.appendChild(tdType);

        // 3. License Plate Text Badge
        const tdPlate = document.createElement('td');
        const plateSpan = document.createElement('span');
        plateSpan.className = 'plate-text-plain';
        plateSpan.textContent = item.plate.toUpperCase();
        tdPlate.appendChild(plateSpan);
        tr.appendChild(tdPlate);

        // 4. Crop image thumb (with zoom click modal)
        const tdImg = document.createElement('td');
        if (item.plate_img) {
            const imgContainer = document.createElement('div');
            imgContainer.className = 'plate-image-container';

            const img = document.createElement('img');
            img.src = item.plate_img;
            img.alt = 'Plate crop';
            img.loading = 'lazy';

            imgContainer.appendChild(img);
            imgContainer.addEventListener('click', function () {
                openLightbox(item.plate_img, `Biển số xe: ${item.plate} (${item.vehicle_type})`);
            });
            tdImg.appendChild(imgContainer);
        } else {
            tdImg.innerHTML = '<span style="color: var(--text-muted); font-size: 0.8rem; font-style: italic;">Không có ảnh</span>';
        }
        tr.appendChild(tdImg);

        // 5. Time
        const tdTime = document.createElement('td');
        tdTime.textContent = item.time;
        tr.appendChild(tdTime);

        // 6. Source Badge
        const tdSource = document.createElement('td');
        const srcBadge = document.createElement('span');
        srcBadge.className = 'badge';

        if (item.source_type === 'Ảnh') {
            srcBadge.classList.add('badge-src-image');
            srcBadge.innerHTML = '<i class="fa-solid fa-image"></i> Ảnh';
        } else if (item.source_type === 'Video') {
            srcBadge.classList.add('badge-src-video');
            srcBadge.innerHTML = '<i class="fa-solid fa-video"></i> Video';
        } else if (item.source_type === 'Webcam') {
            srcBadge.classList.add('badge-src-webcam');
            srcBadge.innerHTML = '<i class="fa-solid fa-camera"></i> Webcam';
        } else {
            srcBadge.classList.add('badge-unknown');
            srcBadge.textContent = item.source_type;
        }
        tdSource.appendChild(srcBadge);
        tr.appendChild(tdSource);

        // 7. Delete Action Button
        const tdActions = document.createElement('td');
        const delBtn = document.createElement('button');
        delBtn.className = 'delete-btn';
        delBtn.title = 'Xóa lịch sử này';
        delBtn.innerHTML = '<i class="fa-solid fa-trash-can"></i>';

        delBtn.addEventListener('click', function () {
            deleteRecord(item.id, item.plate);
        });

        tdActions.appendChild(delBtn);
        tr.appendChild(tdActions);

        // Append to tbody
        tableBody.appendChild(tr);
    });

    // Render Pagination Controls if totalPages > 1
    if (totalPages > 1 && paginationControls) {
        const prevBtn = document.createElement('button');
        prevBtn.className = 'pagination-btn';
        prevBtn.disabled = currentPage === 1;
        prevBtn.innerHTML = '<i class="fa-solid fa-chevron-left"></i> Trang trước';
        prevBtn.addEventListener('click', () => {
            currentPage--;
            filterAndRenderTable();
        });

        const infoSpan = document.createElement('span');
        infoSpan.className = 'pagination-info';
        infoSpan.innerHTML = 'Trang ';

        const pageInput = document.createElement('input');
        pageInput.type = 'number';
        pageInput.className = 'pagination-input';
        pageInput.min = 1;
        pageInput.max = totalPages;
        pageInput.value = currentPage;

        const navigateToPage = () => {
            let val = parseInt(pageInput.value, 10);
            if (isNaN(val) || val < 1) val = 1;
            if (val > totalPages) val = totalPages;

            if (val !== currentPage) {
                currentPage = val;
                filterAndRenderTable();
            } else {
                pageInput.value = currentPage;
            }
        };

        pageInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                navigateToPage();
            }
        });

        pageInput.addEventListener('blur', () => {
            navigateToPage();
        });

        const totalSpan = document.createElement('span');
        totalSpan.innerHTML = ` / ${totalPages}`;

        infoSpan.appendChild(pageInput);
        infoSpan.appendChild(totalSpan);

        const nextBtn = document.createElement('button');
        nextBtn.className = 'pagination-btn';
        nextBtn.disabled = currentPage === totalPages;
        nextBtn.innerHTML = 'Trang sau <i class="fa-solid fa-chevron-right"></i>';
        nextBtn.addEventListener('click', () => {
            currentPage++;
            filterAndRenderTable();
        });

        paginationControls.appendChild(prevBtn);
        paginationControls.appendChild(infoSpan);
        paginationControls.appendChild(nextBtn);
    }
}

/* Click-to-zoom Lightbox */
function openLightbox(imgSrc, captionText) {
    const lightbox = document.getElementById('image-lightbox');
    const lightboxImg = document.getElementById('lightbox-img');
    const caption = document.getElementById('lightbox-caption');

    if (lightboxImg) lightboxImg.src = imgSrc;
    if (caption) caption.textContent = captionText;
    if (lightbox) lightbox.classList.remove('hidden');
}

/* Delete a recognition record */
function deleteRecord(id, plate) {
    if (confirm(`Bạn có chắc chắn muốn xóa lịch sử nhận dạng của xe biển số "${plate}" không?`)) {
        fetch(`/admin/api/delete/${id}`, {
            method: 'POST'
        })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    // Re-fetch immediately to update all counters and values
                    fetchStatsAndHistory();
                } else {
                    alert('Lỗi: ' + data.message);
                }
            })
            .catch(err => {
                console.error('Delete record error:', err);
                alert('Lỗi kết nối mạng, không thể xóa!');
            });
    }
}

/* Draw/Update dynamic stats charts */
function updateCharts(stats, history) {
    const vCanvas = document.getElementById('vehicle-distribution-chart');
    const fCanvas = document.getElementById('time-frequency-chart');
    if (!vCanvas || !fCanvas) return;

    // Destroy existing charts to prevent memory leaks and hover bugs
    if (vehicleChart) {
        vehicleChart.destroy();
        vehicleChart = null;
    }
    if (frequencyChart) {
        frequencyChart.destroy();
        frequencyChart = null;
    }

    // -------------------------------------------------------------
    // CHART 1: Vehicle Type Distribution (Doughnut Chart)
    // -------------------------------------------------------------
    const motorbikeCount = stats.motorbike || 0;
    const carCount = stats.car || 0;
    const otherCount = stats.other || 0;

    const vCtx = vCanvas.getContext('2d');

    // If all counts are zero, show empty state in chart
    const hasData = (motorbikeCount + carCount + otherCount) > 0;
    const chartLabels = hasData ? ['Xe máy', 'Ô tô', 'Xe tải'] : ['Không có dữ liệu'];
    const chartData = hasData ? [motorbikeCount, carCount, otherCount] : [1];
    const chartColors = hasData
        ? ['rgba(245, 158, 11, 0.75)', 'rgba(16, 185, 129, 0.75)', 'rgba(139, 92, 246, 0.75)']
        : ['rgba(156, 163, 175, 0.2)'];
    const chartBorders = hasData
        ? ['#f59e0b', '#10b981', '#8b5cf6']
        : ['rgba(156, 163, 175, 0.4)'];

    vehicleChart = new Chart(vCtx, {
        type: 'doughnut',
        data: {
            labels: chartLabels,
            datasets: [{
                data: chartData,
                backgroundColor: chartColors,
                borderColor: chartBorders,
                borderWidth: 1.5,
                hoverOffset: 12
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        color: '#9ca3af',
                        font: { family: 'Outfit', size: 12 },
                        padding: 15
                    }
                },
                tooltip: {
                    enabled: hasData,
                    titleFont: { family: 'Outfit', size: 13 },
                    bodyFont: { family: 'Outfit', size: 12 }
                }
            },
            cutout: '65%'
        }
    });

    // -------------------------------------------------------------
    // CHART 2: Detection Frequency Over Time (Line Chart)
    // -------------------------------------------------------------
    const fCtx = fCanvas.getContext('2d');

    // Group and sort data by time depending on the current time mode
    const activeTab = document.querySelector('.time-tab.active');
    const mode = activeTab ? activeTab.getAttribute('data-time-mode') : 'today';

    let labels = [];
    let counts = [];

    if (history && history.length > 0) {
        if (mode === 'today' || mode === 'day') {
            // Get local date for comparison
            const localDate = new Date();
            const localYear = localDate.getFullYear();
            const localMonth = String(localDate.getMonth() + 1).padStart(2, '0');
            const localDay = String(localDate.getDate()).padStart(2, '0');
            const currentTodayStr = `${localYear}-${localMonth}-${localDay}`;
            
            let targetDate = currentTodayStr;
            if (mode === 'day') {
                const dayInput = document.getElementById('filter-input-day');
                if (dayInput && dayInput.value) {
                    targetDate = dayInput.value;
                }
            }

            // Group by HOUR (00h to 23h) for the specific target date
            const hourGroups = {};
            for (let i = 0; i < 24; i++) {
                hourGroups[i] = 0;
            }

            history.forEach(item => {
                if (item.time && item.time.startsWith(targetDate)) {
                    const hour = parseInt(item.time.split(' ')[1].split(':')[0], 10);
                    if (!isNaN(hour) && hour >= 0 && hour < 24) {
                        hourGroups[hour]++;
                    }
                }
            });

            for (let i = 0; i < 24; i++) {
                labels.push(`${i}h`);
                counts.push(hourGroups[i]);
            }
        } else if (mode === 'month') {
            // Group by DAY OF THE MONTH (1 to 31)
            const localDateForMonth = new Date();
            const localYearForMonth = localDateForMonth.getFullYear();
            const localMonthForMonth = String(localDateForMonth.getMonth() + 1).padStart(2, '0');
            let selectedMonth = `${localYearForMonth}-${localMonthForMonth}`; // YYYY-MM
            const monthInput = document.getElementById('filter-input-month');
            if (monthInput && monthInput.value) {
                selectedMonth = monthInput.value;
            }
            const parts = selectedMonth.split('-');
            const year = parseInt(parts[0], 10);
            const m = parseInt(parts[1], 10);
            const daysInMonth = new Date(year, m, 0).getDate(); // Get total days

            const dayGroups = {};
            for (let d = 1; d <= daysInMonth; d++) {
                dayGroups[d] = 0;
            }

            history.forEach(item => {
                if (item.time) {
                    const dateParts = item.time.split(' ')[0].split('-');
                    const day = parseInt(dateParts[2], 10);
                    const itemMonth = `${dateParts[0]}-${dateParts[1]}`;
                    if (itemMonth === selectedMonth && !isNaN(day) && day >= 1 && day <= daysInMonth) {
                        dayGroups[day]++;
                    }
                }
            });

            for (let d = 1; d <= daysInMonth; d++) {
                labels.push(`${d}`);
                counts.push(dayGroups[d]);
            }
        } else {
            // mode === 'range' or 'all'
            // Group by DATE (YYYY-MM-DD)
            const dateGroups = {};
            history.forEach(item => {
                if (item.time) {
                    const dateStr = item.time.split(' ')[0];
                    dateGroups[dateStr] = (dateGroups[dateStr] || 0) + 1;
                }
            });

            // Sort dates chronologically
            const sortedDates = Object.keys(dateGroups).sort();

            if (sortedDates.length > 0) {
                if (sortedDates.length === 1) {
                    labels = ['', sortedDates[0], ''];
                    counts = [0, dateGroups[sortedDates[0]], 0];
                } else {
                    sortedDates.forEach(date => {
                        const p = date.split('-');
                        labels.push(`${p[2]}/${p[1]}`);
                        counts.push(dateGroups[date]);
                    });
                }
            } else {
                labels = ['Không có dữ liệu'];
                counts = [0];
            }
        }
    } else {
        labels = ['Không có dữ liệu'];
        counts = [0];
    }

    const gradient = fCtx.createLinearGradient(0, 0, 0, 250);
    gradient.addColorStop(0, 'rgba(59, 130, 246, 0.45)');
    gradient.addColorStop(1, 'rgba(6, 182, 212, 0.01)');

    frequencyChart = new Chart(fCtx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Số lượng xe nhận dạng',
                data: counts,
                backgroundColor: gradient,
                borderColor: '#3b82f6',
                borderWidth: 2,
                pointBackgroundColor: '#06b6d4',
                pointBorderColor: 'rgba(255, 255, 255, 0.8)',
                pointBorderWidth: 1.5,
                pointRadius: 4,
                pointHoverRadius: 6,
                fill: true,
                tension: 0.35
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    titleFont: { family: 'Outfit', size: 13 },
                    bodyFont: { family: 'Outfit', size: 12 }
                }
            },
            scales: {
                x: {
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)',
                        borderColor: 'transparent'
                    },
                    ticks: {
                        color: '#9ca3af',
                        font: { family: 'Outfit', size: 11 }
                    }
                },
                y: {
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)',
                        borderColor: 'transparent'
                    },
                    ticks: {
                        color: '#9ca3af',
                        font: { family: 'Outfit', size: 11 },
                        stepSize: 1,
                        precision: 0
                    },
                    min: 0
                }
            }
        }
    });
}
