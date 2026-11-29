// SAMPLE DATA — replace before launch.
import { priceList } from "./prices";

export interface Stat {
  value: number;
  suffix?: string;
  label: string;
  sample?: boolean;
}

export const homeStats: readonly Stat[] = [
  { value: 24, label: "giờ mỗi ngày" },
  { value: 7, label: "ngày mỗi tuần" },
  { value: priceList.items.length, label: "hạng mục có giá niêm yết" },
  {
    value: 30,
    suffix: " phút",
    label: "thời gian thợ đến dự kiến",
    sample: true,
  },
];

export const trustChips: readonly string[] = [
  "Làm cả đêm & ngày lễ",
  "Báo giá trước khi làm",
  "Thợ đến tận nhà",
];

export const processSteps: readonly { title: string; description: string }[] = [
  {
    title: "Gọi hoặc đặt lịch",
    description:
      "Gọi điện, nhắn Zalo hoặc gửi yêu cầu trên trang và mô tả sự cố bạn đang gặp.",
  },
  {
    title: "Thợ đến kiểm tra, báo giá",
    description:
      "Thợ đến tận nhà xem tình trạng thực tế và báo giá để bạn quyết định trước khi làm.",
  },
  {
    title: "Sửa xong mới thanh toán",
    description:
      "Bạn kiểm tra lại kết quả sau khi sửa, hài lòng rồi mới thanh toán.",
  },
];

export const faq: readonly { q: string; a: string }[] = [
  {
    q: "Có làm ban đêm và ngày lễ không?",
    a: "Có. Chúng tôi nhận yêu cầu cả ban đêm và ngày lễ. Làm ngoài giờ có thể có phụ phí, bạn xem ghi chú ở bảng giá và hỏi lại khi gọi.",
  },
  {
    q: "Bao lâu thì thợ đến?",
    a: "Thời gian đến tùy khu vực, thời điểm và số yêu cầu đang chờ. Khi gọi lại xác nhận, chúng tôi sẽ báo thời gian dự kiến cho bạn.",
  },
  {
    q: "Giá có thay đổi sau khi đã báo giá không?",
    a: "Thợ báo giá sau khi kiểm tra và trước khi làm. Nếu phát sinh hạng mục mới, thợ sẽ trao đổi và chỉ làm tiếp khi bạn đồng ý.",
  },
  {
    q: "Có bảo hành sau khi sửa không?",
    a: "Điều kiện bảo hành tùy theo hạng mục và vật tư. Bạn hãy hỏi thợ để được nói rõ trước khi bắt đầu làm.",
  },
];
