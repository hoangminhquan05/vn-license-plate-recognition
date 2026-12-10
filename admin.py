import os
import datetime
# pyrefly: ignore [missing-import]
from flask import Blueprint, render_template, request, jsonify, session, redirect, url_for

# Define the admin Blueprint
admin_bp = Blueprint('admin', __name__, template_folder='templates', static_folder='static')

# Database configuration
DB_CONFIG = {
    'host': os.getenv('DB_HOST', 'localhost'),
    'port': int(os.getenv('DB_PORT', '3306')),
    'user': os.getenv('DB_USER', 'root'),
    'password': os.getenv('DB_PASSWORD', ''),
    'database': os.getenv('DB_NAME', 'autoplate')
}

# Try to import pymysql safely
HAS_PYMYSQL = False
try:
    import pymysql
    HAS_PYMYSQL = True
except ImportError:
    print("Warning: 'pymysql' package is not installed. Admin page will run in demo/mock mode.")
    print("To enable database support, please install it: pip install pymysql")

def get_db_connection():
    """
    Establishes a connection to the MySQL database.
    Returns None if database connection fails or pymysql is not installed.
    """
    if not HAS_PYMYSQL:
        return None
    try:
        connection = pymysql.connect(
            host=DB_CONFIG['host'],
            port=DB_CONFIG['port'],
            user=DB_CONFIG['user'],
            password=DB_CONFIG['password'],
            database=DB_CONFIG['database'],
            charset='utf8mb4',
            cursorclass=pymysql.cursors.DictCursor
        )
        return connection
    except Exception as e:
        print(f"Database connection failed: {e}")
        return None

def translate_vehicle_type(v_type):
    """
    Translates vehicle types to Vietnamese.
    """
    if not v_type:
        return 'Chưa rõ'
    v_type_lower = str(v_type).lower().strip()
    if 'motorbike' in v_type_lower or 'motorcycle' in v_type_lower or 'xe may' in v_type_lower or 'xe máy' in v_type_lower:
        return 'Xe máy'
    if 'car' in v_type_lower or 'oto' in v_type_lower or 'ô tô' in v_type_lower or 'automobile' in v_type_lower:
        return 'Ô tô'
    if 'truck' in v_type_lower or 'xe tải' in v_type_lower or 'tải' in v_type_lower:
        return 'Xe tải'
    return v_type.capitalize()

def translate_source_type(s_type):
    """
    Translates source types to Vietnamese.
    """
    if not s_type:
        return 'Ảnh'
    s_type_lower = str(s_type).lower().strip()
    if s_type_lower == 'image' or s_type_lower == 'ảnh':
        return 'Ảnh'
    if s_type_lower == 'video':
        return 'Video'
    if s_type_lower == 'webcam':
        return 'Webcam'
    return s_type.capitalize()

def save_detection(vehicle_type, plate_text, plate_img_path, source_type):
    """
    Saves a license plate detection record to the database.
    """
    translated_vehicle = translate_vehicle_type(vehicle_type)
    translated_source = translate_source_type(source_type)
    now = datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')

    conn = get_db_connection()
    if conn:
        try:
            with conn.cursor() as cursor:
                sql = """
                INSERT INTO `detection` (`vehicle_type`, `plate`, `plate_img`, `time`, `source_type`)
                VALUES (%s, %s, %s, %s, %s)
                """
                cursor.execute(sql, (translated_vehicle, plate_text, plate_img_path, now, translated_source))
            conn.commit()
            print(f"Database: Saved detection - {translated_vehicle} {plate_text}")
            return True
        except Exception as e:
            print(f"Failed to insert detection record: {e}")
        finally:
            conn.close()
    else:
        print(f"Demo Mode: Simulating database save - {translated_vehicle} {plate_text}")
    return False

# data Demo Mode
MOCK_DETECTIONS = [
    {
        'id': 1,
        'vehicle_type': 'Xe máy',
        'plate': '50N199999',
        'plate_img': 'https://res.cloudinary.com/draj7ffsn/image/upload/v1780219988/edbe6tjc8kspbzk1irrk.jpg',
        'time': (datetime.datetime.now() - datetime.timedelta(minutes=10)).strftime('%Y-%m-%d %H:%M:%S'),
        'source_type': 'Ảnh'
    },
    {
        'id': 2,
        'vehicle_type': 'Ô tô',
        'plate': '30G12345',
        'plate_img': 'https://res.cloudinary.com/draj7ffsn/image/upload/v1780219988/edbe6tjc8kspbzk1irrk.jpg',
        'time': (datetime.datetime.now() - datetime.timedelta(hours=2)).strftime('%Y-%m-%d %H:%M:%S'),
        'source_type': 'Video'
    },
    {
        'id': 3,
        'vehicle_type': 'Xe máy',
        'plate': '29S188888',
        'plate_img': 'https://res.cloudinary.com/draj7ffsn/image/upload/v1780219988/edbe6tjc8kspbzk1irrk.jpg',
        'time': (datetime.datetime.now() - datetime.timedelta(hours=4)).strftime('%Y-%m-%d %H:%M:%S'),
        'source_type': 'Webcam'
    }
]

# Admin Authentication Middleware
def is_logged_in():
    return 'admin_logged_in' in session and session['admin_logged_in']

# Routes
@admin_bp.route('/')
def dashboard():
    """
    Renders the admin dashboard. Redirects to login if not authenticated.
    """
    if not is_logged_in():
        return redirect(url_for('admin.login'))
    return render_template('admin_dashboard.html')

@admin_bp.route('/login', methods=['GET'])
def login():
    """
    Renders the admin login page. Redirects to dashboard if already logged in.
    """
    if is_logged_in():
        return redirect(url_for('admin.dashboard'))
    return render_template('admin_login.html')

@admin_bp.route('/api/login', methods=['POST'])
def api_login():
    """
    Handles admin authentication.
    """
    data = request.json or {}
    username = data.get('username')
    password = data.get('password')

    if not username or not password:
        return jsonify({'success': False, 'message': 'Vui lòng điền đầy đủ thông tin!'}), 400

    conn = get_db_connection()
    if conn:
        try:
            with conn.cursor() as cursor:
                sql = "SELECT * FROM `adminaccount` WHERE `userName` = %s AND `pass` = %s"
                cursor.execute(sql, (username, password))
                user = cursor.fetchone()
                
                if user:
                    session['admin_logged_in'] = True
                    session['admin_username'] = username
                    return jsonify({'success': True, 'message': 'Đăng nhập thành công!'})
                else:
                    return jsonify({'success': False, 'message': 'Tài khoản hoặc mật khẩu không chính xác!'})
        except Exception as e:
            return jsonify({'success': False, 'message': f'Lỗi hệ thống database: {str(e)}'}), 500
        finally:
            conn.close()
    else:
        return jsonify({'success': False, 'message': 'Lỗi kết nối cơ sở dữ liệu! Vui lòng kiểm tra lại cấu hình.'}), 500

@admin_bp.route('/api/logout', methods=['POST'])
def api_logout():
    """
    Logs out the admin user.
    """
    session.pop('admin_logged_in', None)
    session.pop('admin_username', None)
    return jsonify({'success': True, 'message': 'Đã đăng xuất thành công!'})

@admin_bp.route('/api/stats', methods=['GET'])
def api_stats():
    """
    Fetches database statistics and history for the dashboard.
    Supports query filters: date, start_date, end_date, month, all_time.
    """
    if not is_logged_in():
        return jsonify({'success': False, 'message': 'Không có quyền truy cập!'}), 403

    conn = get_db_connection()
    today_date = datetime.date.today().strftime('%Y-%m-%d')

    # Get query parameters
    filter_date = request.args.get('date')
    start_date = request.args.get('start_date')
    end_date = request.args.get('end_date')
    month = request.args.get('month')
    all_time = request.args.get('all_time') == 'true'

    if conn:
        try:
            with conn.cursor() as cursor:
                # Build dynamic SQL where clauses
                stats_where = "WHERE 1=1"
                stats_params = []
                
                history_where = "WHERE 1=1"
                history_params = []

                if filter_date:
                    stats_where += " AND DATE(`time`) = %s"
                    stats_params.append(filter_date)
                    history_where += " AND DATE(`time`) = %s"
                    history_params.append(filter_date)
                elif start_date and end_date:
                    stats_where += " AND DATE(`time`) BETWEEN %s AND %s"
                    stats_params.extend([start_date, end_date])
                    history_where += " AND DATE(`time`) BETWEEN %s AND %s"
                    history_params.extend([start_date, end_date])
                elif month:
                    stats_where += " AND DATE_FORMAT(`time`, '%%Y-%%m') = %s"
                    stats_params.append(month)
                    history_where += " AND DATE_FORMAT(`time`, '%%Y-%%m') = %s"
                    history_params.append(month)
                elif all_time:
                    # stats and history are for all time
                    pass
                else:
                    # Default: stats for today, history for all time (latest 500)
                    stats_where += " AND DATE(`time`) = %s"
                    stats_params.append(today_date)

                # Count statistics
                sql_total = f"SELECT COUNT(*) as count FROM `detection` {stats_where}"
                cursor.execute(sql_total, tuple(stats_params))
                total_cnt = cursor.fetchone()['count']

                sql_motorbike = f"SELECT COUNT(*) as count FROM `detection` {stats_where} AND `vehicle_type` = 'Xe máy'"
                cursor.execute(sql_motorbike, tuple(stats_params))
                motorbike_cnt = cursor.fetchone()['count']

                sql_car = f"SELECT COUNT(*) as count FROM `detection` {stats_where} AND `vehicle_type` = 'Ô tô'"
                cursor.execute(sql_car, tuple(stats_params))
                car_cnt = cursor.fetchone()['count']

                sql_other = f"SELECT COUNT(*) as count FROM `detection` {stats_where} AND `vehicle_type` NOT IN ('Xe máy', 'Ô tô')"
                cursor.execute(sql_other, tuple(stats_params))
                other_cnt = cursor.fetchone()['count']

                # Get detection history (all records sorted by time DESC, matching filter if any)
                sql_history = f"SELECT * FROM `detection` {history_where} ORDER BY `time` DESC LIMIT 500"
                cursor.execute(sql_history, tuple(history_params))
                history = cursor.fetchall()
                
                # Format datetimes to string for JSON serialization
                for row in history:
                    if isinstance(row['time'], datetime.datetime):
                        row['time'] = row['time'].strftime('%Y-%m-%d %H:%M:%S')

                return jsonify({
                    'success': True,
                    'is_demo': False,
                    'stats': {
                        'total': total_cnt,
                        'motorbike': motorbike_cnt,
                        'car': car_cnt,
                        'other': other_cnt
                    },
                    'history': history
                })
        except Exception as e:
            return jsonify({'success': False, 'message': f'Lỗi truy vấn dữ liệu: {str(e)}'}), 500
        finally:
            conn.close()
    else:
        return jsonify({
            'success': False,
            'message': 'Lỗi kết nối cơ sở dữ liệu! Vui lòng khởi động MySQL hoặc kiểm tra lại cấu hình.'
        }), 500

@admin_bp.route('/api/delete/<int:record_id>', methods=['POST'])
def api_delete_record(record_id):
    """
    Deletes a detection record (Optional premium feature).
    """
    if not is_logged_in():
        return jsonify({'success': False, 'message': 'Không có quyền truy cập!'}), 403

    conn = get_db_connection()
    if conn:
        try:
            with conn.cursor() as cursor:
                # Optionally delete plate image file
                sql_select = "SELECT `plate_img` FROM `detection` WHERE `id` = %s"
                cursor.execute(sql_select, (record_id,))
                row = cursor.fetchone()
                if row and row['plate_img'] and row['plate_img'].startswith('/static/'):
                    # Strip leading slash and delete local file if exists
                    file_path = row['plate_img'].lstrip('/')
                    if os.path.exists(file_path):
                        os.remove(file_path)

                sql_delete = "DELETE FROM `detection` WHERE `id` = %s"
                cursor.execute(sql_delete, (record_id,))
            conn.commit()
            return jsonify({'success': True, 'message': 'Xóa bản ghi thành công!'})
        except Exception as e:
            return jsonify({'success': False, 'message': f'Lỗi khi xóa bản ghi: {str(e)}'}), 500
        finally:
            conn.close()
    else:
        return jsonify({
            'success': False,
            'message': 'Lỗi kết nối cơ sở dữ liệu! Không thể xóa bản ghi.'
        }), 500
