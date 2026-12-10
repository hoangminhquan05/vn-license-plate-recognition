// Global function to play AI TTS for license plates
function playTTS(text) {
    if (!text || text === "..." || text.includes("Đang") || text.toLowerCase().includes("không")) return;
    // Extract only alphanumeric characters (A-Z, 0-9) to pass clean text to TTS
    const cleanText = text.replace(/[^A-Za-z0-9]/g, '').trim();
    if (!cleanText) return;

    // Play audio from our backend proxy endpoint
    const audio = new Audio('/api/tts?text=' + encodeURIComponent(cleanText));
    audio.play().catch(e => console.error("TTS playback error:", e));
}

document.addEventListener('DOMContentLoaded', () => {
    // --- TABS LOGIC ---
    const tabBtns = document.querySelectorAll('.tab-btn');
    const tabContents = document.querySelectorAll('.tab-content');

    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            // Remove active class from all
            tabBtns.forEach(b => b.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));

            // Add active class to clicked
            btn.classList.add('active');
            const tabId = btn.getAttribute('data-tab');
            document.getElementById(tabId).classList.add('active');

            // Reset tracker when switching tabs to avoid state leaking between modes
            fetch('/api/reset_tracker', { method: 'POST' }).catch(e => console.error("Reset tracker error:", e));
        });
    });

    // --- DRAG AND DROP LOGIC ---
    function setupDragAndDrop(uploadAreaId, inputId, handleFileCallback) {
        const dropZone = document.getElementById(uploadAreaId);
        const fileInput = document.getElementById(inputId);

        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
            dropZone.addEventListener(eventName, preventDefaults, false);
        });

        function preventDefaults(e) {
            e.preventDefault();
            e.stopPropagation();
        }

        ['dragenter', 'dragover'].forEach(eventName => {
            dropZone.addEventListener(eventName, () => dropZone.classList.add('dragover'), false);
        });

        ['dragleave', 'drop'].forEach(eventName => {
            dropZone.addEventListener(eventName, () => dropZone.classList.remove('dragover'), false);
        });

        dropZone.addEventListener('drop', (e) => {
            let dt = e.dataTransfer;
            let files = dt.files;
            handleFiles(files);
        });

        fileInput.addEventListener('change', function () {
            handleFiles(this.files);
        });

        function handleFiles(files) {
            if (files.length > 0) {
                handleFileCallback(files[0]);
            }
        }
    }

    // --- IMAGE TAB LOGIC ---
    const imageUploadArea = document.getElementById('image-upload-area');
    const imageResultArea = document.getElementById('image-result-area');
    const imagePreview = document.getElementById('image-preview');
    const imageResult = document.getElementById('image-result');
    const imageProcessing = document.getElementById('image-processing');
    const imagePlateInfo = document.getElementById('image-plate-info');
    const imagePlateText = document.getElementById('image-plate-text');
    const imageActionFooter = document.getElementById('image-action-footer');
    const resetImageBtn = document.getElementById('reset-image-btn');

    setupDragAndDrop('image-upload-area', 'image-input', async (file) => {
        if (!file.type.startsWith('image/')) {
            alert('Vui lòng chọn một tập tin hình ảnh.');
            return;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
            // Show UI
            imageUploadArea.classList.add('hidden');
            imageResultArea.classList.remove('hidden');
            imageActionFooter.classList.remove('hidden');

            // Set image source
            imagePreview.src = e.target.result;
            imageResult.classList.add('hidden');
            imagePlateInfo.classList.add('hidden');
            imageProcessing.classList.remove('hidden');
        };
        reader.readAsDataURL(file);

        // Prepare form data
        const formData = new FormData();
        formData.append('image', file);

        try {
            // Call Flask API
            const response = await fetch('/api/detect_image', {
                method: 'POST',
                body: formData
            });

            const data = await response.json();

            imageProcessing.classList.add('hidden');

            if (data.success) {
                // Update with annotated image
                imageResult.src = data.image;
                imageResult.classList.remove('hidden');

                // Show info if detected
                if ((data.plates && data.plates.length > 0) || (data.vehicles && data.vehicles.length > 0)) {
                    if (data.vehicles && data.vehicles.length > 0) {
                        const allVehicles = data.vehicles.map(v => v.type).join(', ');
                        document.getElementById('image-vehicle-text').textContent = allVehicles;
                    } else {
                        document.getElementById('image-vehicle-text').textContent = "Không tìm thấy";
                    }

                    if (data.plates && data.plates.length > 0) {
                        const allTexts = data.plates.map(p => p.text).join(', ');
                        document.getElementById('image-plate-text').textContent = allTexts;

                        // Show TTS speaker button
                        const speakBtn = document.getElementById('speak-image-plate-btn');
                        if (speakBtn) speakBtn.classList.remove('hidden');
                    } else {
                        document.getElementById('image-plate-text').textContent = "Không tìm thấy";
                        // Hide TTS speaker button
                        const speakBtn = document.getElementById('speak-image-plate-btn');
                        if (speakBtn) speakBtn.classList.add('hidden');
                    }

                    imagePlateInfo.classList.remove('hidden');

                    // --- GENERATE IMAGE SUMMARY CARDS (MỚI) ---
                    if (data.plates && data.plates.length > 0) {
                        const summaryContainer = document.getElementById('image-summary');
                        const summaryContent = document.getElementById('image-summary-content');

                        if (summaryContainer && summaryContent) {
                            summaryContent.innerHTML = '';
                            let hasSummaryData = false;

                            data.plates.forEach(item => {
                                hasSummaryData = true;
                                const card = document.createElement('div');
                                card.className = "summary-card";
                                card.style.cssText = "background: rgba(255,255,255,0.08); padding: 15px; border-radius: 12px; border-left: 4px solid #4facfe; display: flex; align-items: center; justify-content: space-between; gap: 15px; box-shadow: 0 4px 15px rgba(0,0,0,0.2); transition: transform 0.2s ease, box-shadow 0.2s ease;";

                                // Dynamic hover effects
                                card.addEventListener('mouseenter', () => {
                                    card.style.transform = 'translateY(-2px)';
                                    card.style.boxShadow = '0 6px 20px rgba(79, 172, 254, 0.25)';
                                    card.style.background = 'rgba(255,255,255,0.12)';
                                });
                                card.addEventListener('mouseleave', () => {
                                    card.style.transform = 'translateY(0)';
                                    card.style.boxShadow = '0 4px 15px rgba(0,0,0,0.2)';
                                    card.style.background = 'rgba(255,255,255,0.08)';
                                });

                                const typeLower = item.vehicle_type ? item.vehicle_type.toLowerCase() : "";
                                const typeIcon = typeLower.includes('xe máy') ? 'motorcycle' :
                                    ((typeLower.includes('ô tô') || typeLower.includes('xe tải') || typeLower.includes('car')) ? 'car' : 'truck');

                                card.innerHTML = `
                                    <div style="display: flex; flex-direction: column; gap: 5px; flex-grow: 1;">
                                        <span style="font-weight: 600; color: rgba(255,255,255,0.7); font-size: 0.85rem; display: flex; align-items: center; gap: 6px;">
                                            <i class="fa-solid fa-${typeIcon}" style="color: #4facfe;"></i> ${item.vehicle_type || "Chưa rõ"} (Độ tin cậy: ${item.confidence.toFixed(2)})
                                        </span>
                                        <span style="font-size: 1.25rem; font-weight: 700; color: #00ff00; font-family: 'Outfit', sans-serif; letter-spacing: 1px; display: flex; align-items: center; gap: 10px;">
                                            ${item.text}
                                            <button class="speaker-btn-mini" onclick="playTTS('${item.text}')" title="Đọc biển số AI" style="background: rgba(0, 255, 0, 0.15); border: 1px solid rgba(0, 255, 0, 0.3); color: #a7f3d0; padding: 4px 8px; border-radius: 4px; cursor: pointer; font-size: 0.75rem; font-family: inherit; display: inline-flex; align-items: center; gap: 4px; pointer-events: auto;"><i class="fa-solid fa-volume-high"></i> Đọc</button>
                                            <button class="lookup-btn-mini" title="Tra cứu phạt nguội" style="background: rgba(79, 172, 254, 0.15); border: 1px solid rgba(79, 172, 254, 0.3); color: #93c5fd; padding: 4px 8px; border-radius: 4px; cursor: pointer; font-size: 0.75rem; font-family: inherit; display: inline-flex; align-items: center; gap: 4px; pointer-events: auto;"><i class="fa-solid fa-search"></i> Tra cứu</button>
                                        </span>
                                    </div>
                                    ${item.plate_img_url ? `
                                    <div style="width: 100px; height: 50px; border-radius: 6px; overflow: hidden; border: 1px solid rgba(255,255,255,0.2); background: rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center;" title="Ảnh cắt biển số">
                                        <img src="${item.plate_img_url}" alt="Biển số" style="max-width: 100%; max-height: 100%; object-fit: contain;">
                                    </div>
                                    ` : ''}
                                `;

                                // Attach fast lookup event listener
                                const lookupBtn = card.querySelector('.lookup-btn-mini');
                                if (lookupBtn) {
                                    lookupBtn.addEventListener('click', (e) => {
                                        e.stopPropagation();
                                        const violationLookupForm = document.getElementById('violation-lookup-form');
                                        const lookupVehicleType = document.getElementById('lookup-vehicle-type');
                                        const lookupPlateNumber = document.getElementById('lookup-plate-number');

                                        if (violationLookupForm) {
                                            violationLookupForm.classList.remove('hidden');

                                            if (typeLower.includes('xe máy')) {
                                                lookupVehicleType.value = "motorbike";
                                            } else if (typeLower.includes('ô tô') || typeLower.includes('xe tải') || typeLower.includes('car')) {
                                                lookupVehicleType.value = "car";
                                            } else {
                                                lookupVehicleType.value = "";
                                            }

                                            lookupPlateNumber.value = item.text !== "Không rõ" ? item.text : "";

                                            loadCaptcha();

                                            violationLookupForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                        }
                                    });
                                }

                                summaryContent.appendChild(card);
                            });

                            if (hasSummaryData) {
                                summaryContainer.classList.remove('hidden');
                            }
                        }
                    }
                } else {
                    document.getElementById('image-vehicle-text').textContent = "Không tìm thấy";
                    document.getElementById('image-plate-text').textContent = "Không tìm thấy";
                    // Hide TTS speaker button
                    const speakBtn = document.getElementById('speak-image-plate-btn');
                    if (speakBtn) speakBtn.classList.add('hidden');
                    imagePlateInfo.classList.remove('hidden');
                }
            } else {
                alert("Lỗi: " + data.error);
                imageResult.src = imagePreview.src;
                imageResult.classList.remove('hidden');
            }
        } catch (error) {
            console.error("Error detecting plate:", error);
            imageProcessing.classList.add('hidden');
            alert("Lỗi kết nối đến server!");
            imageResult.src = imagePreview.src;
            imageResult.classList.remove('hidden');
        }
    });

    resetImageBtn.addEventListener('click', () => {
        imageResultArea.classList.add('hidden');
        imageActionFooter.classList.add('hidden');
        imageUploadArea.classList.remove('hidden');
        document.getElementById('image-input').value = '';

        // Hide TTS speaker button
        const speakBtn = document.getElementById('speak-image-plate-btn');
        if (speakBtn) speakBtn.classList.add('hidden');

        // Hide image summary section
        const imageSummary = document.getElementById('image-summary');
        if (imageSummary) {
            imageSummary.classList.add('hidden');
            const summaryContent = document.getElementById('image-summary-content');
            if (summaryContent) summaryContent.innerHTML = '';
        }

        const violationLookupForm = document.getElementById('violation-lookup-form');
        if (violationLookupForm) {
            violationLookupForm.classList.add('hidden');
        }

        // Reset tracker state on server
        fetch('/api/reset_tracker', { method: 'POST' }).catch(e => console.error(e));
    });

    const speakImagePlateBtn = document.getElementById('speak-image-plate-btn');
    if (speakImagePlateBtn) {
        speakImagePlateBtn.addEventListener('click', () => {
            const plateText = document.getElementById('image-plate-text').textContent;
            playTTS(plateText);
        });
    }

    const lookupViolationBtn = document.getElementById('lookup-violation-btn');
    if (lookupViolationBtn) {
        lookupViolationBtn.addEventListener('click', () => {
            const violationLookupForm = document.getElementById('violation-lookup-form');
            const lookupVehicleType = document.getElementById('lookup-vehicle-type');
            const lookupPlateNumber = document.getElementById('lookup-plate-number');

            violationLookupForm.classList.toggle('hidden');

            if (!violationLookupForm.classList.contains('hidden')) {
                // Lấy thông tin từ kết quả nhận diện
                const vehicleText = document.getElementById('image-vehicle-text').textContent.toLowerCase();
                const plateText = document.getElementById('image-plate-text').textContent;

                // Xử lý auto-select loại xe
                if (vehicleText !== "không tìm thấy" && vehicleText !== "...") {
                    if (vehicleText.includes('motorbike') || vehicleText.includes('xe máy') || vehicleText.includes('motor')) {
                        lookupVehicleType.value = "motorbike";
                    } else if (vehicleText.includes('car') || vehicleText.includes('truck') || vehicleText.includes('oto')) {
                        lookupVehicleType.value = "car";
                    } else {
                        lookupVehicleType.value = "";
                    }
                } else {
                    lookupVehicleType.value = "";
                }

                lookupPlateNumber.value = (plateText !== "Không tìm thấy" && plateText !== "...") ? plateText : "";

                // Gọi hàm load captcha
                loadCaptcha();
            }
        });
    }

    async function loadCaptcha() {
        const img = document.getElementById('captcha-img');
        const loading = document.getElementById('captcha-loading');
        const nonceInput = document.getElementById('lookup-nonce');
        const sessionIdInput = document.getElementById('lookup-session-id');
        const captchaInput = document.getElementById('lookup-captcha');
        const resultDisplay = document.getElementById('violation-result-display');

        if (!img || !loading) return;

        img.style.display = 'none';
        loading.style.display = 'flex';
        captchaInput.value = '';
        if (resultDisplay && !resultDisplay.innerHTML.includes('gov-results-wrap')) {
            resultDisplay.innerHTML = '';
        }

        try {
            const res = await fetch('/api/violation/get_captcha');
            const data = await res.json();

            if (data.success) {
                nonceInput.value = data.nonce;
                sessionIdInput.value = data.session_id;
                img.src = data.image;

                img.onload = () => {
                    loading.style.display = 'none';
                    img.style.display = 'block';
                };
            } else {
                alert("Lỗi tải Captcha: " + data.error);
                loading.style.display = 'none';
            }
        } catch (error) {
            console.error(error);
            loading.style.display = 'none';
        }
    }

    const refreshCaptchaBtn = document.getElementById('refresh-captcha-btn');
    if (refreshCaptchaBtn) {
        refreshCaptchaBtn.addEventListener('click', loadCaptcha);
    }

    const submitLookupBtn = document.getElementById('submit-lookup-btn');
    if (submitLookupBtn) {
        submitLookupBtn.addEventListener('click', async () => {
            const vehicleType = document.getElementById('lookup-vehicle-type').value;
            const plateNumber = document.getElementById('lookup-plate-number').value;
            const captchaAnswer = document.getElementById('lookup-captcha').value;
            const nonce = document.getElementById('lookup-nonce').value;
            const sessionId = document.getElementById('lookup-session-id').value;
            const resultDisplay = document.getElementById('violation-result-display');

            if (!vehicleType || !plateNumber || !captchaAnswer) {
                alert('Vui lòng điền đầy đủ loại xe, biển số và mã xác minh!');
                return;
            }

            submitLookupBtn.disabled = true;
            submitLookupBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang tra cứu...';
            resultDisplay.innerHTML = '';

            try {
                const res = await fetch('/api/violation/lookup', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        vehicle_type: vehicleType,
                        plate_number: plateNumber,
                        nonce: nonce,
                        session_id: sessionId,
                        captcha_answer: captchaAnswer
                    })
                });

                const data = await res.json();

                if (data.success) {
                    // Phân tích HTML trả về để lấy kết quả
                    const parser = new DOMParser();
                    const doc = parser.parseFromString(data.html, 'text/html');
                    const resultWrap = doc.querySelector('.gov-results-wrap') || doc.querySelector('.gov-error-box');

                    if (resultWrap) {
                        resultDisplay.innerHTML = resultWrap.outerHTML;
                    } else {
                        resultDisplay.innerHTML = '<p style="color: #ff4d4d;">Không thể trích xuất dữ liệu từ trang gốc. Có thể định dạng web đã thay đổi.</p>';
                    }

                    // Xóa mã captcha sau khi tra cứu thành công
                    document.getElementById('lookup-captcha').value = '';

                } else {
                    if (data.wrong_captcha) {
                        resultDisplay.innerHTML = '<p style="color: #ff4d4d;"><i class="fa-solid fa-circle-exclamation"></i> Mã xác minh không đúng. Đang tải mã mới...</p>';
                        // Tải lại captcha
                        loadCaptcha();
                    } else {
                        alert("Lỗi tra cứu: " + data.error);
                    }
                }
            } catch (error) {
                console.error(error);
                alert("Lỗi kết nối đến server!");
            } finally {
                submitLookupBtn.disabled = false;
                submitLookupBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Gửi Tra cứu';
            }
        });
    }

    // --- VIDEO TAB LOGIC ---
    const videoUploadArea = document.getElementById('video-upload-area');
    const videoResultArea = document.getElementById('video-result-area');
    const videoInputPreview = document.getElementById('video-input-preview');
    const videoResultPreview = document.getElementById('video-result-preview');
    const videoActionFooter = document.getElementById('video-action-footer');
    const resetVideoBtn = document.getElementById('reset-video-btn');
    const downloadVideoBtn = document.getElementById('download-video-btn');

    setupDragAndDrop('video-upload-area', 'video-input', async (file) => {
        const fileName = file.name.toLowerCase();
        const isVideoExt = fileName.endsWith('.mp4') || fileName.endsWith('.avi') || fileName.endsWith('.webm') || fileName.endsWith('.mkv') || fileName.endsWith('.mov');

        if (!file.type.startsWith('video/') && !isVideoExt) {
            alert('Vui lòng chọn một tập tin video (MP4/AVI/WEBM/MOV).');
            return;
        }

        // Show UI and input video immediately
        videoUploadArea.classList.add('hidden');
        videoResultArea.classList.remove('hidden');
        videoActionFooter.classList.add('hidden');

        // Load original video
        const inputVideoUrl = URL.createObjectURL(file);
        videoInputPreview.src = inputVideoUrl;
        videoInputPreview.classList.remove('hidden');
        videoInputPreview.load();

        const videoProcessing = document.getElementById('video-processing');
        videoProcessing.classList.remove('hidden');
        videoResultPreview.classList.add('hidden');

        const formData = new FormData();
        formData.append('video', file);

        try {
            const response = await fetch('/api/detect_video', {
                method: 'POST',
                body: formData
            });
            const data = await response.json();

            videoProcessing.classList.add('hidden');

            if (data.success) {
                // Thêm timestamp để trình duyệt load lại video thay vì dùng cache
                const videoUrl = data.video_url + "?t=" + new Date().getTime();
                videoResultPreview.src = videoUrl;
                videoResultPreview.classList.remove('hidden');
                videoActionFooter.classList.remove('hidden');

                // Hiển thị thống kê (Summary)
                if (data.summary) {
                    const summaryContainer = document.getElementById('video-summary');
                    const summaryContent = document.getElementById('video-summary-content');

                    summaryContent.innerHTML = '';
                    let hasData = false;

                    data.summary.forEach(item => {
                        hasData = true;
                        const card = document.createElement('div');
                        card.className = "summary-card";
                        card.style.cssText = "background: rgba(255,255,255,0.08); padding: 15px; border-radius: 12px; border-left: 4px solid #4facfe; display: flex; align-items: center; justify-content: space-between; gap: 15px; box-shadow: 0 4px 15px rgba(0,0,0,0.2); transition: transform 0.2s ease, box-shadow 0.2s ease;";

                        // Dynamic hover effects
                        card.addEventListener('mouseenter', () => {
                            card.style.transform = 'translateY(-2px)';
                            card.style.boxShadow = '0 6px 20px rgba(79, 172, 254, 0.25)';
                            card.style.background = 'rgba(255,255,255,0.12)';
                        });
                        card.addEventListener('mouseleave', () => {
                            card.style.transform = 'translateY(0)';
                            card.style.boxShadow = '0 4px 15px rgba(0,0,0,0.2)';
                            card.style.background = 'rgba(255,255,255,0.08)';
                        });

                        const typeLower = item.vehicle_type.toLowerCase();
                        const typeIcon = typeLower.includes('xe máy') ? 'motorcycle' :
                            (typeLower.includes('ô tô') ? 'car' : 'truck');

                        card.innerHTML = `
                            <div style="display: flex; flex-direction: column; gap: 5px; flex-grow: 1;">
                                <span style="font-weight: 600; color: rgba(255,255,255,0.7); font-size: 0.85rem; display: flex; align-items: center; gap: 6px;">
                                    <i class="fa-solid fa-${typeIcon}" style="color: #4facfe;"></i> ${item.vehicle_type} (ID: ${item.track_id})
                                </span>
                                <span style="font-size: 1.25rem; font-weight: 700; color: #00ff00; font-family: 'Outfit', sans-serif; letter-spacing: 1px; display: flex; align-items: center; gap: 10px;">
                                    ${item.plate_number}
                                    <button class="speaker-btn-mini" onclick="playTTS('${item.plate_number}')" title="Đọc biển số AI" style="background: rgba(0, 255, 0, 0.15); border: 1px solid rgba(0, 255, 0, 0.3); color: #a7f3d0; padding: 4px 8px; border-radius: 4px; cursor: pointer; font-size: 0.75rem; font-family: inherit; display: inline-flex; align-items: center; gap: 4px; pointer-events: auto;"><i class="fa-solid fa-volume-high"></i> Đọc</button>
                                </span>
                            </div>
                            ${item.plate_img_url ? `
                            <div style="width: 100px; height: 50px; border-radius: 6px; overflow: hidden; border: 1px solid rgba(255,255,255,0.2); background: rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center;" title="Ảnh cắt biển số">
                                <img src="${item.plate_img_url}" alt="Biển số" style="max-width: 100%; max-height: 100%; object-fit: contain;">
                            </div>
                            ` : ''}
                        `;
                        summaryContent.appendChild(card);
                    });

                    if (hasData) {
                        summaryContainer.classList.remove('hidden');
                    } else {
                        summaryContent.innerHTML = '<p style="color: rgba(255,255,255,0.5); grid-column: 1/-1;">Không tìm thấy phương tiện hoặc biển số nào rõ ràng.</p>';
                        summaryContainer.classList.remove('hidden');
                    }
                }

                // Cập nhật nút tải xuống
                if (downloadVideoBtn) {
                    downloadVideoBtn.href = data.video_url;
                }

                // Play processed video
                videoResultPreview.load();
                videoResultPreview.play();
            } else {
                alert("Lỗi: " + data.error);
                resetVideoBtn.click();
            }
        } catch (error) {
            console.error("Error detecting video:", error);
            videoProcessing.classList.add('hidden');
            alert("Lỗi kết nối hoặc xử lý video (Video có thể quá nặng)!");
            resetVideoBtn.click();
        }
    });

    resetVideoBtn.addEventListener('click', () => {
        videoInputPreview.pause();
        videoInputPreview.src = "";
        videoResultPreview.pause();
        videoResultPreview.src = "";

        videoResultArea.classList.add('hidden');
        document.getElementById('video-summary').classList.add('hidden');
        document.getElementById('video-summary-content').innerHTML = '';
        videoActionFooter.classList.add('hidden');
        videoUploadArea.classList.remove('hidden');
        document.getElementById('video-input').value = '';
    });

    // --- REALTIME TAB LOGIC ---
    const startCameraBtn = document.getElementById('start-camera-btn');
    const stopCameraBtn = document.getElementById('stop-camera-btn');
    const cameraFeed = document.getElementById('camera-feed');
    const cameraPlaceholder = document.getElementById('camera-placeholder');
    const realtimeLogList = document.getElementById('realtime-log-list');
    const cameraCanvas = document.getElementById('camera-canvas');
    const cameraResult = document.getElementById('camera-result');

    let mediaStream = null;
    let realtimeProcessing = false;
    let realtimeLoopId = null;
    let isProcessingFrame = false; // Cờ kiểm soát gửi ảnh bất đồng bộ chống nghẽn
    const offscreenCanvas = document.createElement('canvas'); // Canvas ẩn phục vụ chụp ảnh ngầm

    startCameraBtn.addEventListener('click', async () => {
        try {
            // Reset tracker ID when starting a new session
            //await fetch('/api/reset_tracker', { method: 'POST' }).catch(e => console.error(e));

            mediaStream = await navigator.mediaDevices.getUserMedia({ video: true });
            cameraFeed.srcObject = mediaStream;

            cameraPlaceholder.classList.add('hidden');
            cameraFeed.classList.remove('hidden');
            cameraCanvas.classList.remove('hidden'); // Hiển thị canvas overlay
            startCameraBtn.classList.add('hidden');
            stopCameraBtn.classList.remove('hidden');
            cameraResult.classList.add('hidden'); // Giữ camera-result luôn ẩn

            // Remove "Camera off" messages when starting
            const emptyLogs = realtimeLogList.querySelectorAll('.empty-log');
            emptyLogs.forEach(el => el.remove());

            realtimeProcessing = true;
            isProcessingFrame = false;
            processCameraFrame();

        } catch (err) {
            alert("Không thể truy cập camera: " + err.message);
        }
    });

    stopCameraBtn.addEventListener('click', () => {
        realtimeProcessing = false;
        if (realtimeLoopId) {
            clearTimeout(realtimeLoopId);
        }

        if (mediaStream) {
            mediaStream.getTracks().forEach(track => track.stop());
            mediaStream = null;
        }

        cameraFeed.srcObject = null;
        cameraFeed.classList.add('hidden');
        cameraCanvas.classList.add('hidden'); // Ẩn canvas overlay

        // Clear canvas
        try {
            const ctx = cameraCanvas.getContext('2d');
            ctx.clearRect(0, 0, cameraCanvas.width, cameraCanvas.height);
        } catch (e) { }

        cameraResult.classList.add('hidden');
        cameraResult.src = "";
        cameraPlaceholder.classList.remove('hidden');
        stopCameraBtn.classList.add('hidden');
        startCameraBtn.classList.remove('hidden');

        // Reset tracker state on server when stopping camera
        fetch('/api/reset_tracker', { method: 'POST' }).catch(e => console.error(e));

        // Add "Camera off" message only if it doesn't exist yet
        if (!realtimeLogList.querySelector('.empty-log')) {
            const offMsg = document.createElement('li');
            offMsg.className = 'empty-log';
            offMsg.style.color = '#ff4d4d';
            offMsg.textContent = '--- Camera đã tắt ---';
            realtimeLogList.prepend(offMsg);
        }
    });

    // Hàm vẽ Bounding Box công nghệ cao (HUD Neon Targeting)
    function drawPremiumBox(ctx, box, color, labelText, isFinal = false) {
        const [x1, y1, x2, y2] = box;
        const w = x2 - x1;
        const h = y2 - y1;
        const cornerLength = Math.min(15, w * 0.2, h * 0.2); // Chiều dài của các góc tiêu cự

        ctx.save();

        // 1. Hiệu ứng Neon Phát Sáng (Glow) nhẹ
        ctx.shadowBlur = 6;
        ctx.shadowColor = color;

        // 2. Phủ màu trong suốt nhẹ phía trong hộp nhận diện
        ctx.fillStyle = isFinal ? 'rgba(16, 185, 129, 0.06)' : (color === '#3b82f6' ? 'rgba(59, 130, 246, 0.02)' : 'rgba(16, 185, 129, 0.02)');
        ctx.fillRect(x1, y1, w, h);

        // 3. Vẽ đường viền mảnh của hộp chính
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(x1, y1, w, h);

        // 4. Vẽ các góc tiêu cự dày hơn (Targeting Brackets) cho cảm giác AI công nghệ cao
        ctx.lineWidth = 3.5;
        ctx.beginPath();

        // Góc trên - bên trái
        ctx.moveTo(x1 + cornerLength, y1);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x1, y1 + cornerLength);

        // Góc trên - bên phải
        ctx.moveTo(x2 - cornerLength, y1);
        ctx.lineTo(x2, y1);
        ctx.lineTo(x2, y1 + cornerLength);

        // Góc dưới - bên trái
        ctx.moveTo(x1 + cornerLength, y2);
        ctx.lineTo(x1, y2);
        ctx.lineTo(x1, y2 - cornerLength);

        // Góc dưới - bên phải
        ctx.moveTo(x2 - cornerLength, y2);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2, y2 - cornerLength);

        ctx.stroke();

        // 5. Vẽ nhãn thông tin dạng Capsule (Viên nang) tối màu đè lên trên hộp
        ctx.shadowBlur = 0; // Tắt phát sáng cho văn bản để dễ đọc hơn
        ctx.font = 'bold 11px Outfit, sans-serif';
        const textWidth = ctx.measureText(labelText).width;

        const badgeHeight = 20;
        const badgeWidth = textWidth + 14;
        const badgeX = x1;
        const badgeY = y1 - badgeHeight - 4;

        // Vẽ nền Capsule tối màu (Dark Glassmorphism)
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;

        ctx.beginPath();
        if (ctx.roundRect) {
            ctx.roundRect(badgeX, badgeY, badgeWidth, badgeHeight, 6);
        } else {
            ctx.rect(badgeX, badgeY, badgeWidth, badgeHeight);
        }
        ctx.fill();
        ctx.stroke();

        // Vẽ chữ nhãn bên trong Capsule
        ctx.fillStyle = isFinal ? '#10b981' : '#f8fafc'; // Nổi bật nhãn màu xanh lá nếu là kết quả chốt final
        ctx.fillText(labelText, badgeX + 7, badgeY + 14);

        ctx.restore();
    }

    async function processCameraFrame() {
        if (!realtimeProcessing) return;

        // Nếu đang xử lý frame trước thì chờ và kiểm tra lại sau 15ms
        if (isProcessingFrame) {
            realtimeLoopId = setTimeout(processCameraFrame, 15);
            return;
        }

        if (!cameraFeed.videoWidth) {
            realtimeLoopId = setTimeout(processCameraFrame, 100);
            return;
        }

        // Thiết lập kích thước canvas overlay trên màn hình chỉ 1 lần duy nhất để không bị clear nhấp nháy
        // if (cameraCanvas.width !== 960) {
        //     cameraCanvas.width = 960;
        //     cameraCanvas.height = 720;
        // }
        if (cameraCanvas.width !== cameraFeed.videoWidth) {
            cameraCanvas.width = cameraFeed.videoWidth;
            cameraCanvas.height = cameraFeed.videoHeight;
        }

        // Thiết lập kích thước cho canvas ẩn chụp ngầm
        // offscreenCanvas.width = 960;
        // offscreenCanvas.height = 720;
        offscreenCanvas.width = cameraFeed.videoWidth;
        offscreenCanvas.height = cameraFeed.videoHeight;

        const offscreenCtx = offscreenCanvas.getContext('2d');
        // Chụp frame từ video gốc vào canvas ẩn để gửi đi ngầm (không vẽ đè lên canvas chính trên màn hình!)
        //offscreenCtx.drawImage(cameraFeed, 0, 0, 960, 720);
        offscreenCtx.drawImage(cameraFeed, 0, 0, cameraFeed.videoWidth, cameraFeed.videoHeight);

        // Chuyển sang blob JPEG từ canvas ẩn
        offscreenCanvas.toBlob(async (blob) => {
            if (!blob) {
                if (realtimeProcessing) realtimeLoopId = setTimeout(processCameraFrame, 15);
                return;
            }

            isProcessingFrame = true; // Khóa gửi frame mới

            const formData = new FormData();
            formData.append('image', blob, 'frame.jpg');
            formData.append('source', 'webcam');

            try {
                const response = await fetch('/api/detect_image', {
                    method: 'POST',
                    body: formData
                });

                const data = await response.json();

                if (data.success && realtimeProcessing) {
                    const ctx = cameraCanvas.getContext('2d');
                    // Xóa sạch canvas overlay cũ CHỈ ngay trước khi vẽ đợt mới (Giúp bounding box hiển thị liên tục không chớp tắt!)
                    ctx.clearRect(0, 0, cameraCanvas.width, cameraCanvas.height);

                    // 1. Vẽ bounding boxes của các Phương tiện (Vehicles) màu xanh dương
                    if (data.vehicles && data.vehicles.length > 0) {
                        data.vehicles.forEach(veh => {
                            if (veh.box) {
                                const confidencePercent = veh.confidence.toFixed(3);
                                const labelText = veh.track_id !== -1 ? `${veh.type} ID:${veh.track_id} (${confidencePercent})` : `${veh.type} (${confidencePercent})`;
                                drawPremiumBox(ctx, veh.box, '#3b82f6', labelText, false);
                            }
                        });
                    }

                    // 2. Vẽ bounding boxes của Biển số (Plates) màu xanh lá
                    const detectedIds = new Set();
                    if (data.plates && data.plates.length > 0) {
                        data.plates.forEach(plate => {
                            if (plate.box) {
                                const confidencePercent = plate.confidence.toFixed(3);
                                const labelText = plate.track_id !== -1 ? `Plate ID:${plate.track_id} (${confidencePercent}): ${plate.text} (${plate.vehicle_type})` : `Plate (${confidencePercent}): ${plate.text} (${plate.vehicle_type})`;
                                drawPremiumBox(ctx, plate.box, '#10b981', labelText, plate.is_final);
                            }

                            if (plate.text && plate.text !== "Không rõ" && plate.text !== "Chưa load Model" && plate.track_id !== -1) {
                                detectedIds.add(plate.track_id);
                                addRealtimeLogEntry(plate);
                            }
                        });
                    }

                    // Cập nhật trạng thái "Đang chờ" cho các ID không có trong frame này
                    const allLogItems = realtimeLogList.querySelectorAll('.log-item-container:not(.is-final):not(.is-lost)');
                    allLogItems.forEach(item => {
                        const tid = parseInt(item.id.replace('log-track-', ''));
                        if (!detectedIds.has(tid)) {
                            const headerPlate = item.querySelector('.log-plate');
                            if (!headerPlate.innerHTML.includes('fa-ellipsis')) {
                                headerPlate.innerHTML = `<i class="fa-solid fa-ellipsis fa-fade"></i> Đang chờ tín hiệu (ID: ${tid})`;
                                item.classList.add('is-waiting');
                            }
                        } else {
                            item.classList.remove('is-waiting');
                        }
                    });

                    // Xử lý mất dấu (lost)
                    if (data.lost_ids && data.lost_ids.length > 0) {
                        data.lost_ids.forEach(tid => {
                            handleLostPlate(tid);
                        });
                    }
                }
            } catch (error) {
                console.error("Lỗi khi xử lý frame realtime:", error);
                // Clear canvas khi lỗi
                try {
                    const ctx = cameraCanvas.getContext('2d');
                    ctx.clearRect(0, 0, cameraCanvas.width, cameraCanvas.height);
                } catch (e) { }
            } finally {
                // Giải phóng cờ để gửi frame tiếp theo
                isProcessingFrame = false;
                if (realtimeProcessing) {
                    realtimeLoopId = setTimeout(processCameraFrame, 10);
                }
            }
        }, 'image/jpeg', 0.65);
    }

    // Helper to generate logs
    function addRealtimeLogEntry(plate) {
        const plateText = plate.text;
        const isFinal = plate.is_final;
        const trackId = plate.track_id === -1 ? Date.now() : plate.track_id;

        // Remove empty log message if present
        const emptyLog = realtimeLogList.querySelector('.empty-log');
        if (emptyLog) {
            emptyLog.remove();
        }

        let logItem = document.getElementById(`log-track-${trackId}`);
        const now = new Date();
        const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;

        if (!logItem) {
            logItem = document.createElement('li');
            logItem.id = `log-track-${trackId}`;
            logItem.className = 'log-item-container';
            logItem.innerHTML = `
                <div class="log-header" style="cursor: pointer;">
                    <span class="log-plate"><i class="fa-solid fa-spinner fa-spin"></i> ${plateText}</span>
                    <span class="log-time"><i class="fa-regular fa-clock"></i> ${timeStr}</span>
                </div>
                <ul class="log-details hidden"></ul>
            `;
            realtimeLogList.prepend(logItem);

            // Toggle details on click
            logItem.querySelector('.log-header').addEventListener('click', () => {
                const details = logItem.querySelector('.log-details');
                details.classList.toggle('hidden');
            });
        }

        const detailsList = logItem.querySelector('.log-details');
        const headerPlate = logItem.querySelector('.log-plate');

        // Nếu trước đó bị mất dấu mà nay thấy lại thì gỡ class is-lost
        if (logItem.classList.contains('is-lost')) {
            logItem.classList.remove('is-lost');
        }

        // Tránh trùng lặp text liên tiếp trong chi tiết
        const lastDetail = detailsList.lastElementChild;
        let isDuplicate = lastDetail && lastDetail.textContent === plateText;

        const vehicleType = plate.vehicle_type || "Chưa rõ";
        const typeIcon = vehicleType.includes('Xe máy') ? 'motorcycle' :
            (vehicleType.includes('Ô tô') ? 'car' : 'truck');
        const iconMarkup = vehicleType !== "Chưa rõ" ? `<i class="fa-solid fa-${typeIcon}" style="color: #4facfe; margin: 0 4px;" title="${vehicleType}"></i>` : '';

        if (!isFinal && !isDuplicate) {
            const detailItem = document.createElement('li');
            detailItem.className = 'log-detail-item';
            detailItem.textContent = plateText;
            detailsList.appendChild(detailItem);

            headerPlate.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${iconMarkup}${plateText}`;
        }

        if (isFinal && !logItem.classList.contains('is-final')) {
            // Chốt kết quả
            headerPlate.innerHTML = `
                <span style="display: flex; align-items: center; gap: 8px;">
                    <i class="fa-solid fa-check" style="color: var(--success);"></i> 
                    ${iconMarkup}
                    ${plateText}
                    <button class="speaker-btn-mini" onclick="event.stopPropagation(); playTTS('${plateText}')" title="Đọc biển số AI" style="background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.3); color: #a7f3d0; padding: 4px 8px; border-radius: 4px; cursor: pointer; font-size: 0.75rem; font-family: inherit; display: inline-flex; align-items: center; gap: 4px;"><i class="fa-solid fa-volume-high"></i> Đọc</button>
                </span>
            `;
            logItem.classList.add('is-final');
            logItem.classList.add('final-border');

            // Bổ sung hiển thị loại xe trong chi tiết
            const detailType = document.createElement('li');
            detailType.className = 'log-detail-item';
            detailType.style.color = '#4facfe';
            detailType.innerHTML = `<i class="fa-solid fa-${typeIcon}"></i> Loại xe: <strong>${vehicleType}</strong>`;
            detailsList.appendChild(detailType);

            // Bổ sung hiển thị Lần đọc cuối cùng trước khi chốt
            if (plate.track_id !== -1) {
                const readCount = Array.from(detailsList.children).filter(el => el.textContent.includes('(Đọc lần')).length + 1;
                const detailItem = document.createElement('li');
                detailItem.className = 'log-detail-item';
                detailItem.textContent = `${plateText} (Đọc lần ${readCount})`;
                detailsList.appendChild(detailItem);
            }

            const detailFinal = document.createElement('li');
            detailFinal.className = 'log-detail-item final-detail';
            detailFinal.textContent = `Chốt kết quả: ${plateText}`;
            detailsList.appendChild(detailFinal);
        }

        // Keep list bounded (giữ tối đa 20 ID)
        if (realtimeLogList.children.length > 20) {
            realtimeLogList.lastElementChild.remove();
        }
    }

    function handleLostPlate(trackId) {
        const logItem = document.getElementById(`log-track-${trackId}`);
        if (logItem && !logItem.classList.contains('is-final') && !logItem.classList.contains('is-lost')) {
            const headerPlate = logItem.querySelector('.log-plate');
            const detailsList = logItem.querySelector('.log-details');

            headerPlate.innerHTML = `<i class="fa-solid fa-circle-exclamation" style="color: #ff9800;"></i> Mất dấu biển số (ID: ${trackId})`;
            logItem.classList.add('is-lost');

            const detailItem = document.createElement('li');
            detailItem.className = 'log-detail-item';
            detailItem.style.color = '#ff9800';
            detailItem.textContent = "Mất dấu (Không còn trong khung hình)";
            detailsList.appendChild(detailItem);
        }
    }
});
