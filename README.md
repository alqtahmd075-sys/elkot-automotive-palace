# El Kot Automotive Palace — منصة معرض السيارات الفاخرة (Full-Stack)

مشروع كامل شغّال: **واجهة عربية RTL** (HTML/CSS/JS مع سباقة سبع صفحات) + **باك إند Express + SQLite** مع مصادقة JWT، لوحة تحكم أدمن، سلة شراء، ودفع وتتبع الطلبات.

## 🚀 التشغيل السريع

> المتطلب: **Node.js 22.5 أو أحدث** (يستخدم `node:sqlite` المدمج — لا يحتاج sqlite3 native).

```bash
# 1) تثبيت الحزم
npm install

# 2) إعداد متغيرات البيئة (اختياري للتشغيل المحلي)
cp .env.example .env

# 3) تشغيل السيرفر
npm start
# السيرفر: http://localhost:3002
```

تُنشأ قاعدة البيانات `elkot_database.db` تلقائياً عند أول تشغيل مع حساب أدمن + كتالوج 64 سيارة (12 عربية أساسية + 52 عربية بمواصفات كاملة وأسعار السوق المصري).
لو كانت قاعدة بيانات قديمة تالفة، السيرفر ينشئ قاعدة جديدة تلقائياً.

## 👑 حساب الأدمن الافتراضي

| الحقل | القيمة |
|---|---|
| البريد | `admin@elkot.com` |
| كلمة المرور | تُضبط من متغير البيئة `ADMIN_PASSWORD` |

لوحة الأدمن: `http://localhost:3002/#/admin` — إدارة السيارات (إضافة/تعديل/حذف/نسخ)، الطلبات، الرسائل، العملاء، وملخص الإحصائيات.

## 🗂️ هيكل المشروع

```
├── server.js              # السيرفر الرئيسي (Express + REST API + OAuth)
├── server/config/database.js  # طبقة قاعدة البيانات (node:sqlite) + Seed
├── index.html             # الموقع الكامل (Home, Catalog, Vehicle, Cart, Checkout, Login, Account, Admin)
├── elkot-core.js          # محرك الواجهة: API client + Router + كتالوج/سلة/دفع
├── admin.js               # منطق لوحة تحكم الأدمن
├── script.js              # بيانات العرض الأصلية + النماذج الاحتياطية (offline fallback)
├── style.css              # التصميم (ذهبي #C9A84C / أسود #080A0E، خطوط Cairo/Amiri)
├── login.html             # صفحة دخول مستقلة (legacy)
├── seed.js                # سكربت إدخال بيانات (legacy — للمرجعية)
├── IMAGE-AUDIT.md         # مراجعة الصور (روابط Unsplash مستقرة)
└── .env.example           # قالب متغيرات البيئة
```

## 🔌 أهم مسارات الـ API

| Method | المسار | الوصف |
|---|---|---|
| POST | `/api/auth/login` | تسجيل دخول (يعيد JWT) |
| POST | `/api/register` | إنشاء حساب |
| GET | `/api/me` | بيانات المستخدم الحالي (Bearer) |
| GET | `/api/auth/google` | دخول بجوجل (يتطلب مفاتيح في `.env`) |
| GET | `/api/auth/facebook` | دخول بفيسبوك (يتطلب مفاتيح في `.env`) |
| GET | `/api/cars` | قائمة السيارات — عامة بدون تسجيل دخول (فلاتر: search, brand, condition, status, featured, limit) |
| GET | `/api/cars/:id` | تفاصيل سيارة |
| POST | `/api/orders` | إنشاء طلب شراء |
| GET | `/api/orders/track/:num` | تتبع طلب برقمه |
| POST | `/api/contact` | إرسال رسالة تواصل |
| GET | `/api/admin/dashboard` | إحصائيات لوحة الأدمن (Bearer ADMIN) |
| GET/POST/PUT/DELETE | `/api/cars...` | إدارة السيارات (أدمن) |
| GET/PUT | `/api/orders...` | إدارة الطلبات (أدمن) |
| GET/PUT | `/api/contact...` | إدارة الرسائل (أدمن) |
| GET | `/api/admin/customers` | قائمة العملاء (أدمن) |
| POST | `/api/upload/multiple` | رفع صور (أدمن — يتطلب `multer`) |

## 💾 التخزين والجلسات (مهم على الاستضافة)

- **قاعدة البيانات:** لو `LIBSQL_URL` (أو `TURSO_DATABASE_URL`) و`LIBSQL_TOKEN` متظبطين، كل البيانات بتتحفظ على قاعدة بعيدة (Turso / libSQL) وبالتالي بتفضل موجودة بعد أي إعادة نشر وبتشتغل مع أكثر من نسخة من السيرفر. من غيرهم بيستخدم ملف SQLite محلي للتطوير بس.
- **الصور المرفوعة:** `POST /api/upload/multiple` بيحفظ الصورة **جوّا قاعدة البيانات** (جدول `uploads`) وبيرجّع لينك زي `/uploads/<name>`. السيرفر بيقدّمها من `GET /uploads/:name`. مفيش اعتماد على ديسك محلي، فالملف بيفضل موجود بعد أي redeploy وعلى أي instance. أقصى حجم للصورة الواحدة 4 ميجا (يتغير بـ `UPLOAD_MAX_MB`).
- **الجلسات:** `express-session` متخزنة في جدول `sessions` في نفس قاعدة البيانات بدل الذاكرة، فالجلسة بتفضل شغالة بعد إعادة تشغيل السيرفر. الجلسات المنتهية بتتنضف تلقائياً عند بدء التشغيل.
- **الكتالوج:** `ensureCatalogue()` بتشتغل عند كل تشغيل وبتضيف بس العربيات الناقصة من `CATALOGUE` (بكود زي `EK-0001`)؛ أي عربية المعرض ضافها أو عدّلها بإيده ما بتتلمسش.

## 🛠️ التقنيات

- **Frontend:** HTML5 + CSS3 + Vanilla JS (SPA بـ hash router)، Font Awesome 6، Google Fonts.
- **Backend:** Node.js + Express، JWT، bcryptjs، helmet، CORS، express-session.
- **Database:** SQLite (مدمجة في Node 22 — بدون أي إعداد خارجي).
- **OAuth:** Google + Facebook (ضع المفاتيح في `.env`).

## ⚠️ ملاحظات أمنية

- **غيّر** `JWT_SECRET` و`SESSION_SECRET` في `.env` قبل النشر.
- مفاتيح Google/Facebook يجب أن تُوضع في `.env` فقط — لا تُكتب في الكود.
- درّس `.gitignore` يستثني `.env` وقاعدة البيانات.

## 🌐 النشر

- **الفرنت إند فقط:** يمكن نشره على GitHub Pages (يعمل ببيانات العرض الاحتياطية في `script.js`).
- **المشروع كامل (باك إند):** يحتاج استضافة تدعم Node 22+ مثل Railway / Render / Fly.io — اضبط `BASE_URL` في `.env` على دومين الاستضافة.
