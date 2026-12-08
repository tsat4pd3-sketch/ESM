# ประตูทางเข้า (nginx ไม่ใช้ root — OpenShift) · ชื่อบริการปลายทางตั้งผ่าน env ตอนเริ่ม
FROM nginxinc/nginx-unprivileged:1.27-alpine
ENV AUTH_HOST=auth REST_HOST=rest REALTIME_HOST=realtime STORAGE_HOST=storage FUNCTIONS_HOST=functions WEB_HOST=web
# ลิงก์ DR (:8081) — ค่าเริ่ม = ชี้บริการชุดเดียวกับ Main (ใช้กับซ้อมในเครื่องแบบฐานรวม inet/stack/local)
#   บน OpenShift แบบ 2 ฐาน ตั้งเป็น esm-dr-* ใน esm-stack.yaml
ENV DR_REST_HOST=rest DR_REALTIME_HOST=realtime DR_STORAGE_HOST=storage DR_FUNCTIONS_HOST=functions
# image nginx แทนค่า ${VAR} ใน /etc/nginx/templates/*.template → conf.d ตอนเริ่ม
# NGINX_ENVSUBST_FILTER = แทนเฉพาะตัวแปรของเรา (ไม่งั้น $host/$http_upgrade ของ nginx โดนแทนเป็นค่าว่าง)
ENV NGINX_ENVSUBST_FILTER="^(DR_)?(AUTH|REST|REALTIME|STORAGE|FUNCTIONS|WEB)_HOST$"
COPY nginx.conf /etc/nginx/templates/default.conf.template
EXPOSE 8080 8081
