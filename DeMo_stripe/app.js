// ============================================================
// FILE: app.js - File chính khởi chạy ứng dụng Express
// ============================================================

require('dotenv').config(); // Load biến môi trường từ .env

const express    = require('express');
const session    = require('express-session');
const path       = require('path');
const stripe     = require('stripe')(process.env.STRIPE_SECRET_KEY);

const app  = express();
const PORT = process.env.PORT || 3000;

// ============================================================
// DỮ LIỆU SÁCH - Hardcode 6 cuốn (không cần DB)
// ============================================================
const books = [
  {
    id: 1,
    title: 'Đắc Nhân Tâm',
    author: 'Dale Carnegie',
    price: 85000,
    description: 'Nghệ thuật thu phục lòng người',
    cover: '📘'
  },
  {
    id: 2,
    title: 'Nhà Giả Kim',
    author: 'Paulo Coelho',
    price: 75000,
    description: 'Hành trình theo đuổi ước mơ',
    cover: '📙'
  },
  {
    id: 3,
    title: 'Tư Duy Nhanh Và Chậm',
    author: 'Daniel Kahneman',
    price: 120000,
    description: 'Khám phá cách não bộ hoạt động',
    cover: '📗'
  },
  {
    id: 4,
    title: 'Sapiens',
    author: 'Yuval Noah Harari',
    price: 150000,
    description: 'Lược sử loài người',
    cover: '📕'
  },
  {
    id: 5,
    title: 'Atomic Habits',
    author: 'James Clear',
    price: 110000,
    description: 'Thói quen tí hon thay đổi cuộc đời',
    cover: '📓'
  },
  {
    id: 6,
    title: 'The Lean Startup',
    author: 'Eric Ries',
    price: 95000,
    description: 'Khởi nghiệp tinh gọn',
    cover: '📔'
  }
];

// ============================================================
// CẤU HÌNH MIDDLEWARE
// ============================================================

// Phục vụ file tĩnh (CSS, hình ảnh, ...)
app.use(express.static(path.join(__dirname, 'public')));

// Parse body từ form HTML (application/x-www-form-urlencoded)
app.use(express.urlencoded({ extended: true }));

// Parse body JSON (dùng khi fetch/axios gửi JSON)
app.use(express.json());

// Cấu hình session để lưu giỏ hàng
app.use(session({
  secret: 'bookstore_secret_key_2024', // Khóa bí mật mã hóa session
  resave: false,
  saveUninitialized: true,
  cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 } // 24 giờ
}));

// Cài đặt EJS làm template engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// ============================================================
// HELPER: Tính tổng số lượng sách trong giỏ hàng
// ============================================================
function getCartCount(session) {
  const cart = session.cart || [];
  return cart.reduce((sum, item) => sum + item.quantity, 0);
}

// ============================================================
// ROUTE: TRANG CHỦ - Hiển thị danh sách sách
// ============================================================
app.get('/', (req, res) => {
  console.log('[GET /] Hiển thị trang chủ - danh sách sách');
  const cartCount = getCartCount(req.session);
  res.render('index', { books, cartCount });
});

// ============================================================
// ROUTE: XEM GIỎ HÀNG
// ============================================================
app.get('/cart', (req, res) => {
  console.log('[GET /cart] Xem giỏ hàng');
  const cart      = req.session.cart || [];
  const cartCount = getCartCount(req.session);

  // Tính tổng tiền
  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  res.render('cart', { cart, total, cartCount });
});

// ============================================================
// ROUTE: THÊM VÀO GIỎ HÀNG - POST /cart/add
// ============================================================
app.post('/cart/add', (req, res) => {
  const bookId   = parseInt(req.body.bookId);
  const quantity = parseInt(req.body.quantity) || 1;

  console.log(`[POST /cart/add] BookId=${bookId}, Qty=${quantity}`);

  // Tìm sách trong danh sách
  const book = books.find(b => b.id === bookId);
  if (!book) {
    console.error(`Không tìm thấy sách ID=${bookId}`);
    return res.redirect('/');
  }

  // Khởi tạo giỏ hàng nếu chưa có
  if (!req.session.cart) req.session.cart = [];

  const cart     = req.session.cart;
  const existing = cart.find(item => item.id === bookId);

  if (existing) {
    // Tăng số lượng nếu sách đã có trong giỏ
    existing.quantity += quantity;
    console.log(`Tăng số lượng ${book.title} lên ${existing.quantity}`);
  } else {
    // Thêm sách mới vào giỏ
    cart.push({
      id:       book.id,
      title:    book.title,
      author:   book.author,
      price:    book.price,
      cover:    book.cover,
      quantity: quantity
    });
    console.log(`Thêm mới "${book.title}" vào giỏ hàng`);
  }

  res.redirect('/cart');
});

// ============================================================
// ROUTE: XÓA KHỎI GIỎ HÀNG - POST /cart/remove
// ============================================================
app.post('/cart/remove', (req, res) => {
  const bookId = parseInt(req.body.bookId);
  console.log(`[POST /cart/remove] Xóa BookId=${bookId}`);

  if (req.session.cart) {
    req.session.cart = req.session.cart.filter(item => item.id !== bookId);
    console.log(`Đã xóa sách ID=${bookId} khỏi giỏ hàng`);
  }

  res.redirect('/cart');
});

// ============================================================
// ROUTE: TẠO PHIÊN THANH TOÁN STRIPE - POST /stripe/create-checkout
// ============================================================
app.post('/stripe/create-checkout', async (req, res) => {
  try {
    const cart = req.session.cart || [];

    if (cart.length === 0) {
      console.warn('[Stripe] Giỏ hàng trống, không thể thanh toán');
      return res.redirect('/cart');
    }

    console.log('[POST /stripe/create-checkout] Tạo phiên thanh toán Stripe...');
    console.log('Giỏ hàng:', JSON.stringify(cart));

    // Chuyển đổi giỏ hàng thành line_items cho Stripe
    // Công thức quy đổi: VNĐ / 25000 * 100 = cents USD
    const lineItems = cart.map(item => ({
      price_data: {
        currency: 'usd',
        product_data: {
          name:        item.title,
          description: `Tác giả: ${item.author}`
        },
        // Giá tính bằng cents: VNĐ / 25000 * 100
        unit_amount: Math.round((item.price / 25000) * 100)
      },
      quantity: item.quantity
    }));

    // Tạo phiên Stripe Checkout
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: lineItems,
      mode: 'payment',
      success_url: `${process.env.BASE_URL}/stripe/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:  `${process.env.BASE_URL}/stripe/cancel`,
      // Metadata để debug
      metadata: {
        source: 'bookstore_demo',
        item_count: cart.length.toString()
      }
    });

    console.log(`[Stripe] Phiên tạo thành công: ${session.id}`);
    console.log(`[Stripe] URL thanh toán: ${session.url}`);

    // Redirect 303 sang trang thanh toán Stripe
    res.redirect(303, session.url);

  } catch (error) {
    console.error('[Stripe] Lỗi tạo phiên thanh toán:', error.message);
    res.status(500).send(`<h2>Lỗi: ${error.message}</h2><a href="/cart">Quay lại giỏ hàng</a>`);
  }
});

// ============================================================
// ROUTE: THANH TOÁN THÀNH CÔNG - GET /stripe/success
// ============================================================
app.get('/stripe/success', async (req, res) => {
  try {
    const sessionId = req.query.session_id;
    console.log(`[GET /stripe/success] Session ID: ${sessionId}`);

    // Lấy thông tin phiên thanh toán từ Stripe
    const stripeSession = await stripe.checkout.sessions.retrieve(sessionId);
    console.log('[Stripe] Thông tin giao dịch:', {
      customer_email: stripeSession.customer_details?.email,
      amount_total:   stripeSession.amount_total,
      payment_status: stripeSession.payment_status
    });

    // Xóa giỏ hàng sau khi thanh toán thành công
    req.session.cart = [];

    const cartCount = 0;
    res.render('success', { stripeSession, cartCount });

  } catch (error) {
    console.error('[Stripe] Lỗi lấy thông tin giao dịch:', error.message);
    res.status(500).send(`<h2>Lỗi: ${error.message}</h2><a href="/">Về trang chủ</a>`);
  }
});

// ============================================================
// ROUTE: HỦY THANH TOÁN - GET /stripe/cancel
// ============================================================
app.get('/stripe/cancel', (req, res) => {
  console.log('[GET /stripe/cancel] Khách hàng đã hủy thanh toán');
  const cartCount = getCartCount(req.session);
  res.render('cancel', { cartCount });
});

// ============================================================
// KHỞI CHẠY SERVER
// ============================================================
app.listen(PORT, () => {
  console.log('');
  console.log('╔══════════════════════════════════════════╗');
  console.log('║       📚 BOOKSTORE DEMO - STARTED        ║');
  console.log('╠══════════════════════════════════════════╣');
  console.log(`║  URL   : http://localhost:${PORT}            ║`);
  console.log(`║  Mode  : ${process.env.NODE_ENV || 'development'}                    ║`);
  console.log('║  Pay   : Stripe Checkout (Sandbox)       ║');
  console.log('╚══════════════════════════════════════════╝');
  console.log('');
});

// FILE: app.js
