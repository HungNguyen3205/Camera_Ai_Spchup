export const compositionIds = [
  'thirds',
  'golden_spiral',
  'diagonal',
  'pyramid',
  's_curve',
  'l_shape',
  'radial',
  'frame',
  'golden_triangle',
  'circle',
  'golden_rectangle',
  'cross',
] as const;
export type CompositionId = (typeof compositionIds)[number];
export const compositions: Record<CompositionId, { name: string; short: string; tip: string }> = {
  thirds: {
    name: 'Quy tắc 1/3',
    short: '1/3',
    tip: 'Thử đặt điểm nhấn gần một giao điểm; dành khoảng trống cho hướng nhìn.',
  },
  golden_spiral: {
    name: 'Xoắn ốc vàng',
    short: 'Xoắn ốc',
    tip: 'Đặt điểm nhấn gần tâm xoắn; để các đường nét dẫn mắt vào trong.',
  },
  diagonal: {
    name: 'Đường chéo',
    short: 'Chéo',
    tip: 'Tìm đường chạy chéo khung hình để dẫn mắt và tạo chiều sâu.',
  },
  pyramid: {
    name: 'Kim tự tháp',
    short: 'Tam giác',
    tip: 'Thử gom các điểm chính thành một tam giác, giữ phần đáy cân bằng.',
  },
  s_curve: {
    name: 'Đường chữ S',
    short: 'Chữ S',
    tip: 'Để đường cong dẫn từ tiền cảnh đến điểm nhấn, không cần ép cảnh khớp hoàn toàn.',
  },
  l_shape: {
    name: 'Đường chữ L',
    short: 'Chữ L',
    tip: 'Dùng một đường đứng cùng tiền cảnh ngang để ôm lấy điểm nhấn.',
  },
  radial: {
    name: 'Đường tỏa',
    short: 'Tỏa',
    tip: 'Tìm các đường hướng về một điểm và đặt điểm nhấn gần nơi hội tụ.',
  },
  frame: {
    name: 'Khung trong khung',
    short: 'Khung',
    tip: 'Thử dùng cửa, mái vòm hoặc tán cây làm khung bao quanh điểm nhấn.',
  },
  golden_triangle: {
    name: 'Tam giác vàng',
    short: 'Tam giác vàng',
    tip: 'Căn đường nét chính theo đường chéo; thử đặt điểm nhấn ở các giao điểm.',
  },
  circle: {
    name: 'Đường tròn',
    short: 'Tròn',
    tip: 'Dùng hình tròn hay các chi tiết bao quanh để tập trung ánh nhìn vào giữa.',
  },
  golden_rectangle: {
    name: 'Chữ nhật vàng',
    short: 'Chữ nhật vàng',
    tip: 'Thử cân điểm nhấn với khoảng trống theo các ô chữ nhật lồng nhau.',
  },
  cross: {
    name: 'Đường chữ thập',
    short: 'Chữ thập',
    tip: 'Để các đường ngang và đứng gặp nhau gần điểm nhấn; chú ý giữ máy cân.',
  },
};
