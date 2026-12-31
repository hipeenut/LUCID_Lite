export class AppError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const BUSINESS_MESSAGE_MAP = [
  [/Invalid page limit or offset/i, 'Tham số phân trang không hợp lệ.'],
  [/Invalid gender filter/i, 'Bộ lọc giới tính không hợp lệ.'],
  [/Subtotal must be a non-negative VND integer/i, 'Tạm tính đơn hàng không hợp lệ.'],
  [/Voucher not found/i, 'Mã giảm giá không tồn tại.'],
  [/Voucher is not active at the given time/i, 'Mã giảm giá đã hết hạn hoặc chưa đến thời gian áp dụng.'],
  [/Order does not meet the voucher minimum/i, 'Đơn hàng chưa đạt giá trị tối thiểu để áp dụng mã giảm giá.'],
  [/Invalid revenue date range/i, 'Khoảng ngày báo cáo không hợp lệ (ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc).'],
  [/Invalid variant or cart quantity/i, 'Số lượng hoặc biến thể sản phẩm không hợp lệ.'],
  [/Active customer required/i, 'Chỉ tài khoản khách hàng đang hoạt động mới được thực hiện thao tác này.'],
  [/Active staff or admin required/i, 'Chỉ nhân viên hoặc quản trị viên đang hoạt động mới được thực hiện thao tác này.'],
  [/Active account required/i, 'Tài khoản không hoạt động hoặc không tồn tại.'],
  [/Address not owned by customer/i, 'Địa chỉ giao hàng không thuộc tài khoản của bạn.'],
  [/Customer can only cancel own order/i, 'Khách hàng chỉ được hủy đơn hàng của chính mình.'],
  [/Order not found/i, 'Không tìm thấy đơn hàng.'],
  [/Receipt not found/i, 'Không tìm thấy phiếu nhập kho.'],
  [/Invalid order status/i, 'Trạng thái đơn hàng không hợp lệ.'],
  [/SKU not available/i, 'Sản phẩm hoặc phiên bản SKU hiện không còn mở bán.'],
  [/Insufficient stock for cart quantity/i, 'Số lượng yêu cầu vượt quá tồn kho hiện tại.'],
  [/Cart is empty/i, 'Giỏ hàng đang trống.'],
  [/A cart SKU is no longer available/i, 'Một sản phẩm trong giỏ hàng đã ngừng kinh doanh.'],
  [/Insufficient stock for SKU/i, 'Tồn kho không đủ để hoàn tất đơn hàng.'],
  [/Illegal or repeated order transition/i, 'Chuyển trạng thái đơn hàng không hợp lệ hoặc đã được thực hiện trước đó.'],
  [/Receipt is already posted/i, 'Phiếu nhập kho đã được xác nhận (POSTED) trước đó.'],
  [/Posted receipt items are immutable/i, 'Không thể chỉnh sửa chi tiết của phiếu nhập kho đã xác nhận (POSTED).'],
  [/Supplier is inactive/i, 'Nhà cung cấp đã ngừng hoạt động.'],
  [/Receipt has no items/i, 'Phiếu nhập kho phải có ít nhất một dòng sản phẩm trước khi xác nhận.'],
  [/Review requires a completed order/i, 'Chỉ có thể đánh giá sản phẩm thuộc đơn hàng đã hoàn thành.'],
  [/Review order item cannot be changed/i, 'Không thể thay đổi dòng đơn hàng của đánh giá.'],
];

const UNIQUE_CONSTRAINT_MAP = {
  users_email_key: 'Email này đã được đăng ký.',
  categories_name_key: 'Tên danh mục đã tồn tại.',
  brands_name_key: 'Tên thương hiệu đã tồn tại.',
  colors_name_key: 'Tên màu sắc đã tồn tại.',
  sizes_size_code_key: 'Mã kích cỡ đã tồn tại.',
  products_slug_key: 'Đường dẫn (slug) sản phẩm đã tồn tại.',
  product_variants_sku_key: 'Mã SKU đã tồn tại.',
  uq_variant_product_color_size: 'Biến thể màu sắc và kích cỡ này của sản phẩm đã tồn tại.',
  uq_product_image_object: 'Hình ảnh này đã được gắn cho sản phẩm.',
  vouchers_code_key: 'Mã giảm giá đã tồn tại.',
  reviews_pkey: 'Bạn đã đánh giá sản phẩm này rồi.',
};

function translateBusinessMessage(rawMessage, fallback) {
  if (!rawMessage) return fallback;
  for (const [pattern, localized] of BUSINESS_MESSAGE_MAP) {
    if (pattern.test(rawMessage)) {
      return localized;
    }
  }
  return fallback;
}

export function mapPgError(err, { method = 'GET' } = {}) {
  if (!err || typeof err !== 'object' || !err.code) {
    return null;
  }

  const sqlState = String(err.code);
  const rawMessage = typeof err.message === 'string' ? err.message : '';
  const constraint = typeof err.constraint === 'string' ? err.constraint : '';

  switch (sqlState) {
    case '22023':
    case '22P02': {
      const msg = translateBusinessMessage(rawMessage, 'Tham số hoặc dữ liệu đầu vào không hợp lệ.');
      return new AppError(400, 'INVALID_INPUT', msg);
    }

    case '42501': {
      const msg = translateBusinessMessage(rawMessage, 'Bạn không có quyền thực hiện thao tác này.');
      return new AppError(403, 'FORBIDDEN', msg);
    }

    case '23505': {
      const msg =
        UNIQUE_CONSTRAINT_MAP[constraint] || 'Dữ liệu đã tồn tại, không thể tạo trùng lặp.';
      return new AppError(409, 'CONFLICT', msg);
    }

    case '23503': {
      const isDelete = String(method).toUpperCase() === 'DELETE';
      if (isDelete) {
        return new AppError(
          409,
          'REFERENCED_RECORD',
          'Không thể xóa vì dữ liệu này đang được tham chiếu ở bản ghi khác.',
        );
      }
      return new AppError(
        400,
        'INVALID_REFERENCE',
        'Dữ liệu tham chiếu không tồn tại hoặc không hợp lệ.',
      );
    }

    case '23514': {
      return new AppError(400, 'CONSTRAINT_VIOLATION', 'Dữ liệu vi phạm điều kiện hợp lệ.');
    }

    case '23502': {
      return new AppError(400, 'MISSING_REQUIRED_FIELD', 'Thiếu trường dữ liệu bắt buộc.');
    }

    case '55000': {
      const msg = translateBusinessMessage(
        rawMessage,
        'Thao tác không thể thực hiện do trạng thái dữ liệu hoặc quy tắc nghiệp vụ.',
      );
      return new AppError(409, 'BUSINESS_RULE_VIOLATION', msg);
    }

    default:
      return null;
  }
}
