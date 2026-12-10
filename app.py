import os
import re
import cv2
import base64
import uuid
import time
import requests
import threading
from collections import Counter
import numpy as np
from flask import Flask, request, jsonify, render_template, Response
from dotenv import load_dotenv

load_dotenv()

import cloudinary
import cloudinary.uploader
from admin import admin_bp, save_detection

# CẤU HÌNH & KHỞI TẠO CLOUDINARY

cloudinary_cfg = {
    'cloud_name': os.getenv('CLOUDINARY_CLOUD_NAME', ''),
    'api_key': os.getenv('CLOUDINARY_API_KEY', ''),
    'api_secret': os.getenv('CLOUDINARY_API_SECRET', '')
}

def init_cloudinary():
    if not all(cloudinary_cfg.values()):
        print("Warning: Thiếu cấu hình Cloudinary trong .env. Ảnh biển số sẽ được lưu cục bộ trong static/uploads/plates.")
    cloudinary.config(
        cloud_name=cloudinary_cfg['cloud_name'],
        api_key=cloudinary_cfg['api_key'],
        api_secret=cloudinary_cfg['api_secret']
    )
    print(f"Cloudinary: Initialized successfully with cloud_name: {cloudinary_cfg['cloud_name']}")

# Run initialization
init_cloudinary()


# THIẾT LẬP FLASK & TẢI MÔ HÌNH YOLO

app = Flask(__name__)
app.secret_key = os.getenv('FLASK_SECRET_KEY') or os.urandom(24)
app.register_blueprint(admin_bp, url_prefix='/admin')

try:
    from ultralytics import YOLO
    HAS_YOLO = True
except ImportError:
    HAS_YOLO = False
    print("Warning: ultralytics is not installed. Please install it using 'pip install ultralytics'")

# Initialize models
model_detect = None   # Model 1: Nhận diện xe máy, ô tô, biển số
model_chars = None    # Model 2: Nhận diện ký tự trên biển số
plate_sessions = {}   # Lưu trữ state tracking: crops, độ nét, voting
consecutive_empty_plates = 0 # Đếm số frame liên tiếp không phát hiện BIỂN SỐ để tự động reset tracker

if HAS_YOLO:
    # Model 1: phát hiện xe và biển số
    model_detect_path = os.path.join('models', 'Train_phan_loai', 'best.pt')
    if os.path.exists(model_detect_path):
        model_detect = YOLO(model_detect_path)
        print(f"Loaded vehicle/plate detection model from {model_detect_path}")
    else:
        print(f"Warning: Vehicle detection model not found at {model_detect_path}")

    # Model 2: nhận diện ký tự biển số
    model_chars_path = os.path.join('models', 'Train_bien_so', 'best.pt')
    if os.path.exists(model_chars_path):
        model_chars = YOLO(model_chars_path)
        print(f"Loaded character recognition model from {model_chars_path}")
    else:
        print(f"Warning: Character recognition model not found at {model_chars_path}")


# CÁC HÀM XỬ LÝ LÕI (CORE HELPERS)

def read_plate(plate_img):
    """
    Đọc ký tự trên biển số bằng Model 2 (YOLO nhận diện ký tự).
    Sử dụng thuật toán phân nhóm theo dòng dựa trên tọa độ y và chiều cao ký tự.
    """
    if model_chars is None or plate_img is None or plate_img.size == 0:
        return ""

    # Resize giúp OCR tốt hơn
    h, w = plate_img.shape[:2]
    if w < 300:
        # Nếu biển nhỏ, phóng to để thấy rõ nét
        plate_img_resized = cv2.resize(plate_img, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
    elif w > 800:
        # Nếu biển quá lớn (chụp gần), thu nhỏ về kích thước tối ưu cho YOLO
        new_w = 640
        new_h = int(h * (new_w / w))
        plate_img_resized = cv2.resize(plate_img, (new_w, new_h), interpolation=cv2.INTER_AREA)
    else:
        plate_img_resized = plate_img

    # Dự đoán ký tự
    char_results = model_chars.predict(source=plate_img_resized, conf=0.3, save=False, verbose=False)

    if len(char_results) == 0 or len(char_results[0].boxes) == 0:
        return ""

    characters = []
    for box in char_results[0].boxes:
        x1, y1, x2, y2 = box.xyxy[0].tolist()
        cls = int(box.cls)
        conf = float(box.conf[0])
        char_name = model_chars.names[cls]
        
        characters.append({
            'char': char_name, 
            'x1': x1, 'y1': y1, 'x2': x2, 'y2': y2,
            'x': (x1 + x2) / 2, 
            'y': (y1 + y2) / 2, 
            'h': y2 - y1,
            'conf': conf
        })

    if not characters:
        return ""

    # Lọc các box chồng lấn (NMS cho ký tự)
    # Sắp xếp theo confidence giảm dần
    characters.sort(key=lambda c: c['conf'], reverse=True)
    filtered_chars = []
    
    for char in characters:
        keep = True
        for f_char in filtered_chars:
            # Tính toán diện tích chồng lấn (IOU đơn giản)
            ix1 = max(char['x1'], f_char['x1'])
            iy1 = max(char['y1'], f_char['y1'])
            ix2 = min(char['x2'], f_char['x2'])
            iy2 = min(char['y2'], f_char['y2'])
            
            if ix2 > ix1 and iy2 > iy1:
                inter_area = (ix2 - ix1) * (iy2 - iy1)
                char_area = (char['x2'] - char['x1']) * (char['y2'] - char['y1'])
                # Nếu diện tích chồng lấn > 50% diện tích của box đang xét -> Loại bỏ
                if inter_area / char_area > 0.5:
                    keep = False
                    break
        if keep:
            filtered_chars.append(char)
            
    characters = filtered_chars

    # Sắp xếp theo y để phân nhóm dòng
    characters.sort(key=lambda c: c['y'])

    rows = []
    if characters:
        current_row = [characters[0]]
        for i in range(1, len(characters)):
            # Nếu chênh lệch y nhỏ hơn 50% chiều cao của ký tự, coi như cùng dòng
            if characters[i]['y'] - current_row[-1]['y'] < characters[i]['h'] * 0.5:
                current_row.append(characters[i])
            else:
                rows.append(current_row)
                current_row = [characters[i]]
        rows.append(current_row)

    # Sắp xếp mỗi dòng theo x và nối chuỗi
    final_text = ""
    for row in rows:
        row.sort(key=lambda c: c['x'])
        final_text += "".join([c['char'] for c in row])

    return final_text


def save_plate_crop(plate_crop):
    """
    Saves a cropped plate image. Uploads directly to Cloudinary synchronously from memory.
    If Cloudinary upload fails (e.g., config error or network issue), falls back to local storage.
    """
    if plate_crop is None or plate_crop.size == 0:
        return ""
    
    # 1. Thử upload trực tiếp lên Cloudinary từ bộ nhớ (không lưu file tạm)
    try:
        _, buffer = cv2.imencode('.jpg', plate_crop)
        upload_result = cloudinary.uploader.upload(
            buffer.tobytes(),
            folder="autoPlate/plates",
            resource_type="image"
        )
        url = upload_result.get('secure_url')
        if url:
            print(f"Cloudinary: Successfully uploaded plate crop to {url}")
            return url
    except Exception as e:
        print(f"Cloudinary upload failed: {e}. Falling back to local storage.")
    
    # 2. Phương án dự phòng (Fallback): Lưu cục bộ nếu upload lỗi hoặc không có mạng
    try:
        plates_dir = os.path.join('static', 'uploads', 'plates')
        if not os.path.exists(plates_dir):
            os.makedirs(plates_dir)
        filename = f"plate_{uuid.uuid4().hex[:10]}.jpg"
        filepath = os.path.join(plates_dir, filename)
        cv2.imwrite(filepath, plate_crop)
        print(f"Local Fallback: Saved plate crop locally at {filepath}")
        return f"/static/uploads/plates/{filename}"
    except Exception as e:
        print(f"Failed to save plate crop locally: {e}")
        return ""


# ROUTE TIỆN ÍCH & TRANG CHỦ (UTILITIES)

@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/tts', methods=['GET'])
def text_to_speech():
    """
    API proxy to convert text to speech using Google Translate TTS API.
    Reads license plate character-by-character for maximum clarity in Vietnamese.
    """
    text = request.args.get('text', '')
    if not text:
        return jsonify({'success': False, 'error': 'Không có văn bản'}), 400

    # Format the license plate: clean up, uppercase and separate characters with spaces
    # so Google TTS spells out individual letters and numbers (e.g. "5 1 F 1 2 3 4 5")
    # instead of reading it as a huge number.
    clean_text = "".join(c for c in text if c.isalnum()).upper()
    formatted_text = " ".join(list(clean_text))
    
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.0.0 Safari/537.36'
    }
    url = f"https://translate.google.com/translate_tts?ie=UTF-8&tl=vi&client=tw-ob&q={requests.utils.quote(formatted_text)}"
    
    try:
        res = requests.get(url, headers=headers, timeout=10)
        if res.status_code == 200:
            return Response(res.content, mimetype="audio/mpeg")
        else:
            return jsonify({'success': False, 'error': f'Máy chủ âm thanh trả về mã lỗi: {res.status_code}'}), 502
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


# API NHẬN DIỆN XE & BIỂN SỐ (DETECTION)

@app.route('/api/reset_tracker', methods=['POST'])
def reset_tracker():
    global plate_sessions, model_detect
    plate_sessions = {}
    if model_detect is not None:
        model_detect.predictor = None # Clear predictor state (classes, etc.)
        # If tracker exists, reset it too
        if hasattr(model_detect, 'tracker'):
            model_detect.tracker = None
    return jsonify({'success': True})


@app.route('/api/detect_image', methods=['POST'])
def detect_image():
    global plate_sessions, consecutive_empty_plates
    if 'image' not in request.files:
        return jsonify({'success': False, 'error': 'Không có file ảnh được tải lên'}), 400
    
    file = request.files['image']
    
    # Đọc ảnh trực tiếp từ memory để tránh lỗi khi lưu file tạm
    filestr = file.read()
    npimg = np.frombuffer(filestr, np.uint8)
    img = cv2.imdecode(npimg, cv2.IMREAD_COLOR)
    
    plates_detected = []
    vehicles_detected = []
    annotated_img = None
    plate_detected_this_frame = False
    
    source_type = request.form.get('source', 'image')
    active_ids_this_frame = set()
    
    if model_detect is not None and img is not None:
        if source_type == 'webcam':
            # Nhận dạng và tracking cả Biển Số (Plate) và Phương tiện (Car, Motorbike, Truck)
            target_classes = [k for k, v in model_detect.names.items() if v.lower() in ['plate', 'car', 'motorbike', 'truck']]
            if target_classes:
                results = model_detect.track(source=img, conf=0.25, persist=True, classes=target_classes)
            else:
                results = model_detect.track(source=img, conf=0.25, persist=True)
        else:
            # Nhận diện ảnh tĩnh bình thường (không tracking)
            results = model_detect.predict(source=img, conf=0.25, classes=None)
        
        if len(results) > 0:
            annotated_img = results[0].orig_img.copy()
            
            for r in results:
                boxes = r.boxes
                for box in boxes:
                    # Bounding box
                    x1, y1, x2, y2 = map(int, box.xyxy[0])
                    conf = float(box.conf[0])
                    cls_id = int(box.cls)
                    track_id = int(box.id[0]) if box.id is not None else -1
                    if track_id != -1 and source_type == 'webcam':
                        active_ids_this_frame.add(track_id)
                        
                    label = model_detect.names[cls_id] if hasattr(model_detect, 'names') else str(cls_id)
                    
                    # Thêm track_id vào label nếu có
                    display_label = f"{label} ID:{track_id}" if track_id != -1 else label
                    
                    label_lower = label.lower()
                    
                    if label_lower == 'plate':
                        plate_detected_this_frame = True
                        plate_text = ""
                        plate_crop = r.orig_img[y1:y2, x1:x2]
                        is_final = False
                        plate_img_url = ""
                        
                        
                        if source_type == 'webcam':
                            if track_id == -1:
                                plate_text = "Đang chờ Tracker khởi tạo..."
                            else:
                                if track_id not in plate_sessions:
                                    plate_sessions[track_id] = {
                                        'crops': [],
                                        'votes': [],
                                        'attempts': 0,
                                        'final_text': None,
                                        'vehicle_type': None,
                                        'saved': False,
                                        'best_crop': None
                                    }                                
                                session = plate_sessions[track_id]
                                
                                if session['final_text']:
                                    plate_text = session['final_text']
                                    is_final = True
                                elif plate_crop.size > 0:
                                    # Đánh giá độ nét (Variance of Laplacian)
                                    gray = cv2.cvtColor(plate_crop, cv2.COLOR_BGR2GRAY)
                                    sharpness = cv2.Laplacian(gray, cv2.CV_64F).var()
                                    
                                    session['crops'].append((sharpness, plate_crop))
                                    
                                    if len(session['crops']) >= 3:
                                        # Chọn ảnh nét nhất trong 3 frame
                                        best_crop = max(session['crops'], key=lambda x: x[0])[1]
                                        session['best_crop'] = best_crop
 
                                        # Chạy OCR và tăng số lần thử
                                        text = read_plate(best_crop)
                                        session['attempts'] = session.get('attempts', 0) + 1
                                        if text:
                                            session['votes'].append(text)
                                            
                                        session['crops'] = [] # Reset để gom batch mới
                                        
                                        # Lấy kết quả voting nhiều nhất
                                        if session['votes']:
                                            counts = Counter(session['votes'])
                                            best_text, freq = counts.most_common(1)[0]
                                            
                                            # LÝ DO CHỐT:
                                            # 1. Có 1 kết quả trùng nhau từ 2 lần trở lên -> Chốt ngay
                                            # 2. Hoặc đã thử chạy OCR 3 lần -> Ép chốt kết quả phổ biến nhất (tránh kẹt)
                                            if freq >= 2 or session['attempts'] >= 3:
                                                session['final_text'] = best_text
                                                plate_text = best_text
                                                is_final = True
                                            else:
                                                current_text = text if text else session['votes'][-1]
                                                plate_text = f"{current_text} (Đọc lần {len(session['votes'])})"
                                        else:
                                            # Nếu đã chạy OCR 3 lần nhưng toàn bộ đều thất bại (không đọc được chữ nào)
                                            # -> Ép chốt kết quả là "Không rõ" để tắt spinner, tránh kẹt vô tận
                                            if session['attempts'] >= 3:
                                                session['final_text'] = "Không rõ"
                                                plate_text = "Không rõ"
                                                is_final = True
                                            else:
                                                plate_text = "Đang phân tích..."
                                    else:
                                        # Đang gom frame, hiển thị kết quả tạm nếu có
                                        if session['votes']:
                                            last_text = session['votes'][-1]
                                            plate_text = f"{last_text} (Gom đợt {len(session['votes']) + 1}: {len(session['crops'])}/3)..."
                                        else:
                                            plate_text = f"Đang gom đợt 1 ({len(session['crops'])}/3)..."
                        else:
                            # Chế độ nhận diện ảnh tĩnh bình thường
                            if plate_crop.size > 0:
                                plate_text = read_plate(plate_crop)
                                is_final = True
                                
                                # Tìm xem biển này có nằm trong xe nào không
                                p_cx = (x1 + x2) / 2
                                p_cy = (y1 + y2) / 2
                                static_vehicle_type = "Chưa rõ"
                                for r_sub in results:
                                    for b_sub in r_sub.boxes:
                                        b_cls = int(b_sub.cls)
                                        b_label = model_detect.names[b_cls].lower() if hasattr(model_detect, 'names') else ""
                                        if b_label in ['car', 'motorbike', 'truck']:
                                            bx1, by1, bx2, by2 = map(int, b_sub.xyxy[0])
                                            if bx1 <= p_cx <= bx2 and by1 <= p_cy <= by2:
                                                static_vehicle_type = b_label
                                                break
                                
                                plate_img_url = save_plate_crop(plate_crop)
                                save_detection(static_vehicle_type, plate_text if plate_text else "Không rõ", plate_img_url, 'image')
                        
                        # Thuật toán tìm phương tiện chứa biển số chung (cho cả webcam và ảnh tĩnh)
                        p_cx = (x1 + x2) / 2
                        p_cy = (y1 + y2) / 2
                        matched_vehicle = "Chưa rõ"
                        for r_sub in results:
                            for b_sub in r_sub.boxes:
                                b_cls = int(b_sub.cls)
                                b_label = model_detect.names[b_cls].lower() if hasattr(model_detect, 'names') else ""
                                if b_label in ['car', 'motorbike', 'truck']:
                                    bx1, by1, bx2, by2 = map(int, b_sub.xyxy[0])
                                    if bx1 <= p_cx <= bx2 and by1 <= p_cy <= by2:
                                        if b_label == 'car': matched_vehicle = 'Ô tô'
                                        elif b_label == 'motorbike': matched_vehicle = 'Xe máy'
                                        elif b_label == 'truck': matched_vehicle = 'Xe tải'
                                        break
 
                        # Nếu ở chế độ webcam, lưu trữ loại xe vào session để đồng bộ
                        if source_type == 'webcam' and track_id != -1 and track_id in plate_sessions:
                            session = plate_sessions[track_id]
                            if not session.get('vehicle_type') and matched_vehicle != "Chưa rõ":
                                session['vehicle_type'] = matched_vehicle
                            final_vehicle_type = session.get('vehicle_type') if session.get('vehicle_type') else matched_vehicle
                            # Lưu vào database nếu chốt kết quả và chưa được lưu
                            if is_final and not session.get('saved'):
                                best_crop = session.get('best_crop')
                                if best_crop is None or (hasattr(best_crop, 'size') and best_crop.size == 0):
                                    best_crop = plate_crop # Fallback to current frame's crop
                                
                                plate_img_url = ""
                                if best_crop is not None and (not hasattr(best_crop, 'size') or best_crop.size > 0):
                                    plate_img_url = save_plate_crop(best_crop)
                                
                                save_detection(final_vehicle_type, plate_text if plate_text else "Không rõ", plate_img_url, 'webcam')
                                session['saved'] = True
                        else:
                            final_vehicle_type = matched_vehicle
 
                        plates_detected.append({
                            'text': plate_text if plate_text else "Không rõ",
                            'confidence': round(conf, 2),
                            'box': [x1, y1, x2, y2],
                            'is_final': is_final,
                            'track_id': track_id,
                            'vehicle_type': final_vehicle_type,
                            'plate_img_url': plate_img_url
                        })
                        
                        # Vẽ khung và text lên ảnh
                        display_text = f"{display_label} {conf:.2f}: {plate_text} ({final_vehicle_type})"
                        cv2.rectangle(annotated_img, (x1, y1), (x2, y2), (0, 255, 0), 2)
                        cv2.putText(annotated_img, display_text, (x1, y1 - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 0), 2)
                    
                    elif label_lower in ['car', 'motorbike', 'truck']:
                        # Hiển thị loại xe và độ chính xác cho cả webcam và ảnh tĩnh
                        display_text = f"{display_label} {conf:.2f}"
                        cv2.rectangle(annotated_img, (x1, y1), (x2, y2), (255, 0, 0), 2)
                        cv2.putText(annotated_img, display_text, (x1, y1 - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 0, 0), 2)
                        
                        # Thêm loại xe vào danh sách vehicles
                        vehicles_detected.append({
                            'type': label.capitalize(),
                            'confidence': round(conf, 2),
                            'box': [x1, y1, x2, y2],
                            'track_id': track_id
                        })
        else:
            # Fallback if no result
            annotated_img = img.copy() if img is not None else np.zeros((100, 100, 3), dtype=np.uint8)
    else:
        # Nếu chưa có model, trả về ảnh gốc để demo
        annotated_img = img.copy() if img is not None else np.zeros((100, 100, 3), dtype=np.uint8)
        plates_detected.append({
            'text': "Chưa load Model",
            'confidence': 0.0,
            'box': [0,0,0,0],
            'is_final': True,
            'track_id': -1
        })
        
    lost_ids = []
    if source_type == 'webcam':
        # Cleanup sessions for plates that disappeared for more than 5 frames
        for tid in list(plate_sessions.keys()):
            if tid not in active_ids_this_frame:
                plate_sessions[tid]['missing'] = plate_sessions[tid].get('missing', 0) + 1
                if plate_sessions[tid]['missing'] > 3:
                    lost_ids.append(tid)
                    del plate_sessions[tid]
            else:
                plate_sessions[tid]['missing'] = 0
                
    
    
    # Convert image back to base64
    if source_type == 'webcam':
        img_base64 = ""
    else:
        _, buffer = cv2.imencode('.jpg', annotated_img)
        img_base64 = base64.b64encode(buffer).decode('utf-8')
    
    return jsonify({
        'success': True,
        'image': f"data:image/jpeg;base64,{img_base64}" if source_type != 'webcam' else "",
        'plates': plates_detected,
        'vehicles': vehicles_detected,
        'lost_ids': lost_ids
    })


@app.route('/api/detect_video', methods=['POST'])
def detect_video():
    if 'video' not in request.files:
        return jsonify({'success': False, 'error': 'Không có file video được tải lên'}), 400
    
    file = request.files['video']
    if file.filename == '':
        return jsonify({'success': False, 'error': 'Tên file trống'}), 400
 
    # Ensure uploads directory exists
    upload_dir = os.path.join('static', 'uploads')
    if not os.path.exists(upload_dir):
        os.makedirs(upload_dir)
 
    # Save original video temporarily
    unique_id = str(uuid.uuid4())
    input_filename = f"temp_in_{unique_id}.{file.filename.split('.')[-1]}"
    input_path = os.path.join(upload_dir, input_filename)
    file.save(input_path)
 
    # Output path
    output_filename = f"out_{unique_id}.webm"
    output_path = os.path.join(upload_dir, output_filename)
 
    # Start processing video
    cap = cv2.VideoCapture(input_path)
    if not cap.isOpened():
        return jsonify({'success': False, 'error': 'Không thể mở file video'}), 400
 
    # Get video properties
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS)
    if fps == 0 or fps is None: fps = 30
    
    # Define codec and create VideoWriter
    fourcc = cv2.VideoWriter_fourcc(*'vp80')
    out = cv2.VideoWriter(output_path, fourcc, fps, (width, height))
    
    if not out.isOpened():
        fourcc = cv2.VideoWriter_fourcc(*'XVID')
        out = cv2.VideoWriter(output_path, fourcc, fps, (width, height))
 
    # Local session for tracking plate OCR results within this video
    video_plate_sessions = {}
    
    # Limit processing to first 20 seconds for video files
    frame_limit = int(fps * 20) 
    frame_count = 0
 
    while cap.isOpened() and frame_count < frame_limit:
        ret, frame = cap.read()
        if not ret:
            break
        
        if model_detect is not None:
            # Track on frame (Sử dụng ByteTrack như bản Colab)
            results = model_detect.track(source=frame, conf=0.5, persist=True, tracker="bytetrack.yaml", verbose=False)
            
            if len(results) > 0:
                r = results[0]
                if r.boxes.id is not None:
                    boxes = r.boxes
                    
                    vehicles = []
                    plates = []
                    
                    # First pass: Separate vehicles and plates
                    for box in boxes:
                        x1, y1, x2, y2 = map(int, box.xyxy[0])
                        conf = float(box.conf[0])
                        cls_id = int(box.cls)
                        track_id = int(box.id[0]) if box.id is not None else -1
                        label = model_detect.names[cls_id] if hasattr(model_detect, 'names') else str(cls_id)
                        label_lower = label.lower()
                        
                        obj = {
                            'box': (x1, y1, x2, y2),
                            'conf': conf,
                            'track_id': track_id,
                            'label': label,
                            'label_lower': label_lower
                        }
                        
                        if label_lower in ['car', 'motorbike', 'truck']:
                            vehicles.append(obj)
                        elif label_lower == 'plate':
                            # Bỏ biển quá nhỏ (theo bản Colab)
                            plate_w = x2 - x1
                            plate_h = y2 - y1
                            if plate_w >= 60 and plate_h >= 20:
                                plates.append(obj)
 
                    # Second pass: Process plates and link to vehicles using stable vehicle track ID
                    for plate in plates:
                        px1, py1, px2, py2 = plate['box']
                        p_tid = plate['track_id']
                        
                        # Đọc biển số theo từng frame
                        p_crop = frame[py1:py2, px1:px2]
                        plate_text = ""
                        if p_crop.size > 0:
                            plate_text = read_plate(p_crop)
                        
                        # Chỉ ghi nhận các kết quả đọc được có độ dài từ 4 ký tự trở lên (tránh lỗi đọc thiếu như "92H")
                        if plate_text and len(plate_text) >= 4:
                            plate['text'] = plate_text
                        else:
                            plate['text'] = ""
                            plate_text = ""  # Bỏ qua không đưa vào bình chọn
                        
                        # Tìm xe chứa biển số này ở frame hiện tại để lấy Vehicle Track ID
                        matched_vehicle_type = None
                        matched_vehicle_tid = -1
                        p_cx, p_cy = (px1 + px2) / 2, (py1 + py2) / 2
                        
                        for vehicle in vehicles:
                            vx1, vy1, vx2, vy2 = vehicle['box']
                            if vx1 <= p_cx <= vx2 and vy1 <= p_cy <= vy2:
                                matched_vehicle_type = vehicle['label']
                                matched_vehicle_tid = vehicle['track_id']
                                break
                        
                        # Tạo khóa định danh phiên: Ưu tiên theo ID Xe (ổn định hơn), nếu không có xe thì dùng ID Biển số
                        if matched_vehicle_tid != -1:
                            session_key = f"vehicle_{matched_vehicle_tid}"
                        elif p_tid != -1:
                            session_key = f"plate_{p_tid}"
                        else:
                            session_key = None
                            
                        if session_key is not None:
                            if session_key not in video_plate_sessions:
                                video_plate_sessions[session_key] = {
                                    'plate_votes': [],
                                    'vehicle_votes': [],
                                    'best_crop': None,
                                    'best_conf': 0.0
                                }
                            
                            if plate_text:
                                video_plate_sessions[session_key]['plate_votes'].append(plate_text)
                                
                            if matched_vehicle_type:
                                video_plate_sessions[session_key]['vehicle_votes'].append(matched_vehicle_type)
                                
                            # Cập nhật ảnh cắt biển số nét nhất (dựa trên độ tin cậy conf)
                            if plate['conf'] > video_plate_sessions[session_key]['best_conf']:
                                video_plate_sessions[session_key]['best_conf'] = plate['conf']
                                video_plate_sessions[session_key]['best_crop'] = p_crop.copy() if p_crop.size > 0 else None
 
                    # Third pass: Drawing
                    for vehicle in vehicles:
                        x1, y1, x2, y2 = vehicle['box']
                        label = vehicle['label']
                        track_id = vehicle['track_id']
                        display_text = f"{label} ID:{track_id}"
                        
                        color = (255, 0, 0) # Blue
                        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
                        cv2.putText(frame, display_text, (x1, y1 - 10), 
                                    cv2.FONT_HERSHEY_SIMPLEX, 0.7, color, 2)
 
                    for plate in plates:
                        x1, y1, x2, y2 = plate['box']
                        p_text = plate.get('text', "")
                        conf = plate.get('conf', 0.0)
                        p_tid = plate.get('track_id', -1)
                        color = (0, 255, 0) # Green
                        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
                        
                        # Vẽ nhãn Plate có kèm ID và độ chính xác
                        display_text = f"Plate ID:{p_tid} {conf:.3f}" if p_tid != -1 else f"Plate: {conf:.3f}"
                        cv2.putText(frame, display_text, (x1, y1 - 10), 
                                    cv2.FONT_HERSHEY_SIMPLEX, 0.7, color, 2)
                        
                        if p_text:
                            cv2.putText(frame, p_text, (x1, y2 + 25), 
                                        cv2.FONT_HERSHEY_SIMPLEX, 0.8, color, 2)
 
        out.write(frame)
        frame_count += 1
 
    cap.release()
    out.release()
 
    # Thống kê kết quả từ video_plate_sessions
    summary = []
    for session_key, data in video_plate_sessions.items():
        # Lấy biển số xuất hiện nhiều nhất cho biển này
        if data['plate_votes']:
            counts = Counter(data['plate_votes'])
            best_plate = counts.most_common(1)[0][0]
            
            # Lấy loại xe xuất hiện nhiều nhất cho biển này
            if data['vehicle_votes']:
                v_counts = Counter(data['vehicle_votes'])
                best_v_type = v_counts.most_common(1)[0][0]
            else:
                best_v_type = 'motorbike' # Mặc định nếu không tìm thấy xe chứa biển
                
            v_type = best_v_type.lower()
            if v_type == 'motorbike':
                v_type_vn = 'Xe máy'
            elif v_type == 'car':
                v_type_vn = 'Ô tô'
            elif v_type == 'truck':
                v_type_vn = 'Xe tải'
            else:
                v_type_vn = best_v_type.capitalize()
            
            # Lưu vào database
            if best_plate:
                plate_img_url = ""
                if data.get('best_crop') is not None:
                    plate_img_url = save_plate_crop(data['best_crop'])
                save_detection(best_v_type, best_plate, plate_img_url, 'video')
                
                # Trích xuất số ID dạng số từ session_key (ví dụ: "vehicle_1" -> 1 hoặc "plate_2" -> 2)
                display_id = int(str(session_key).split('_')[1]) if '_' in str(session_key) else session_key
                
                summary.append({
                    'vehicle_type': v_type_vn,
                    'plate_number': best_plate,
                    'track_id': display_id,
                    'plate_img_url': plate_img_url
                })
 
    # Cleanup input file
    try:
        os.remove(input_path)
    except:
        pass
 
    return jsonify({
        'success': True,
        'video_url': f"/static/uploads/{output_filename}",
        'summary': summary
    })


# API TRA CỨU PHẠT NGUỘI (VIOLATION)

@app.route('/api/violation/get_captcha', methods=['GET'])
def violation_get_captcha():
    try:
        s = requests.Session()
        r1 = s.get('https://vnetraffic.org/tra-cuu-phat-nguoi-vnetraffic/')
        nonce_match = re.search(r'name="lookup_nonce" value="(.*?)"', r1.text)
        nonce = nonce_match.group(1) if nonce_match else ""
        
        r2 = s.get('https://vnetraffic.org/wp-json/vnt/v1/captcha/generate')
        data = r2.json()
        return jsonify({
            'success': True,
            'nonce': nonce,
            'session_id': data.get('sessionId'),
            'image': data.get('image')
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})


@app.route('/api/violation/lookup', methods=['POST'])
def violation_lookup():
    try:
        data = request.json
        vehicle_type = data.get('vehicle_type')
        plate_number = data.get('plate_number')
        nonce = data.get('nonce')
        session_id = data.get('session_id')
        captcha_answer = data.get('captcha_answer')
        
        s = requests.Session()
        
        # Verify Captcha
        verify_res = s.post('https://vnetraffic.org/wp-json/vnt/v1/captcha/verify', json={
            'sessionId': session_id,
            'answer': captcha_answer
        })
        verify_data = verify_res.json()
        
        if not verify_data.get('valid') or not verify_data.get('verifyToken'):
            return jsonify({'success': False, 'wrong_captcha': True, 'error': 'Mã xác minh không đúng'})
            
        verify_token = verify_data.get('verifyToken')
        
        # Submit lookup
        form_data = {
            'lookup_nonce': nonce,
            '_wp_http_referer': '/tra-cuu-phat-nguoi-vnetraffic/',
            'vehicleType': vehicle_type,
            'plateNumber': plate_number,
            'lookup_action': '1',
            'captcha_token': verify_token
        }
        
        r = s.post('https://vnetraffic.org/tra-cuu-phat-nguoi-vnetraffic/', data=form_data)
        
        return jsonify({
            'success': True,
            'html': r.text
        })
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})


# KHỞI CHẠY SERVER (MAIN RUNNER)

if __name__ == '__main__':
    app.run(debug=True, port=5000)
