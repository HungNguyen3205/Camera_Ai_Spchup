export const photoSources = {
  nikon: {
    name: 'Diane Berkenfeld · Nikon',
    url: 'https://www.nikonusa.com/learn-and-explore/c/tips-and-techniques/5-easy-composition-guidelines',
  },
  portrait: {
    name: 'Tamara Lackey · Nikon',
    url: 'https://www.nikonusa.com/learn-and-explore/c/tips-and-techniques/when-center-composition-can-elevate-a-portrait',
  },
  craft: {
    name: 'Corey Rich & Dave Black · Nikon',
    url: 'https://www.nikonusa.com/learn-and-explore/c/tips-and-techniques/top-10-photo-tips-for-better-images',
  },
  objects: {
    name: 'Nikon · Chụp đồ vật',
    url: 'https://www.nikonusa.com/learn-and-explore/c/tips-and-techniques/creatively-photographing-objects-up-close',
  },
  triangle: {
    name: 'Tom Bol · Nikon',
    url: 'https://www.nikonusa.com/learn-and-explore/c/ideas-and-inspiration/the-composition-triangle',
  },
  layers: {
    name: 'Alex Webb · Magnum Photos',
    url: 'https://www.magnumphotos.com/arts-culture/alex-webb-the-suffering-of-light/',
  },
  moment: {
    name: 'Henri Cartier-Bresson · Magnum Photos',
    url: 'https://www.magnumphotos.com/theory-and-practice/henri-cartier-bresson-principles-practice/',
  },
  intention: {
    name: 'The Ansel Adams Gallery',
    url: 'https://www.anseladams.com/pages/ansel-adams-timeline',
  },
} as const;
export const photoPrinciples = [
  {
    id: 'subject',
    title: 'Một điểm nhấn rõ ràng',
    text: 'Xác định điều muốn kể; bớt những chi tiết không góp phần cho chủ thể.',
    source: 'objects',
  },
  {
    id: 'thirds',
    title: 'Điểm 1/3, không phải luật cứng',
    text: 'Thử đặt điểm nhấn gần giao điểm, rồi so với cách đặt giữa khung.',
    source: 'nikon',
  },
  {
    id: 'horizon',
    title: 'Cân phần trời và mặt đất',
    text: 'Dành diện tích cho phần hấp dẫn hơn; phản chiếu có thể hợp với bố cục cân giữa.',
    source: 'nikon',
  },
  {
    id: 'lead_room',
    title: 'Chừa chỗ cho hướng nhìn',
    text: 'Thử để khoảng trống trước hướng nhìn hoặc chuyển động của chủ thể.',
    source: 'nikon',
  },
  {
    id: 'leading_lines',
    title: 'Dùng đường nét dẫn mắt',
    text: 'Để đường đi, lan can hoặc các cạnh kiến trúc dẫn vào điểm nhấn.',
    source: 'nikon',
  },
  {
    id: 'center',
    title: 'Chân dung ở giữa vẫn có sức hút',
    text: 'Đặt giữa có chủ đích, làm hậu cảnh gọn và giữ điểm nhấn nổi bật.',
    source: 'portrait',
  },
  {
    id: 'background',
    title: 'Quan sát hậu cảnh và mép ảnh',
    text: 'Đổi vị trí nếu cây, cột hoặc mảng sáng gây nhiễu quanh đầu và thân.',
    source: 'craft',
  },
  {
    id: 'distance',
    title: 'Thử gần hơn để bớt nhiễu',
    text: 'Tiến lại hoặc zoom vừa phải khi chủ thể quá nhỏ; vẫn giữ phần bối cảnh có ý nghĩa.',
    source: 'craft',
  },
  {
    id: 'viewpoint',
    title: 'Đổi góc đứng, không chỉ zoom',
    text: 'Đi vòng, hạ máy hoặc nâng máy để tìm quan hệ mới giữa chủ thể và cảnh.',
    source: 'objects',
  },
  {
    id: 'frame',
    title: 'Tạo khung từ cảnh có sẵn',
    text: 'Thử dùng cửa, vòm hoặc cành cây để hướng ánh nhìn vào trong.',
    source: 'triangle',
  },
  {
    id: 'layers',
    title: 'Kể chuyện bằng nhiều lớp',
    text: 'Thử kết nối tiền cảnh, người và hậu cảnh; chỉ giữ các lớp có liên hệ.',
    source: 'layers',
  },
  {
    id: 'light_color',
    title: 'Tìm nhịp ánh sáng và màu',
    text: 'Quan sát vùng sáng tối và màu tương phản để chọn điểm nhấn có sức hút.',
    source: 'layers',
  },
  {
    id: 'geometry_moment',
    title: 'Hình học gặp khoảnh khắc',
    text: 'Cân các đường nét rồi đợi cử chỉ hoặc chuyển động làm khung hình sống động.',
    source: 'moment',
  },
  {
    id: 'visualize',
    title: 'Hình dung tấm ảnh muốn giữ',
    text: 'Tự hỏi điều gì đáng nhớ trong cảnh trước khi chọn phần sáng tối và khung ảnh.',
    source: 'intention',
  },
  {
    id: 'craft',
    title: 'Kỹ thuật phục vụ ý tưởng',
    text: 'Dùng tính năng camera để thể hiện ý định, thay vì ép mọi ảnh vào một mẫu.',
    source: 'triangle',
  },
] as const;
export const principleIds = photoPrinciples.map((p) => p.id);
export const photographyContext = photoPrinciples
  .map((p) => `${p.id}: ${p.title}. ${p.text}`)
  .join('\n');
