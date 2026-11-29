// SAMPLE DATA — replace before launch.
import type { ContentCategory } from "./prices";

export interface ServiceContent {
  category: ContentCategory;
  path: "/sua-dien" | "/sua-nuoc";
  navLabel: string;
  title: string;
  h1: string;
  metaDescription: string;
  intro: string;
  problems: readonly { title: string; description: string }[];
}

export const services: Record<ContentCategory, ServiceContent> = {
  electrical: {
    category: "electrical",
    path: "/sua-dien",
    navLabel: "Sửa điện",
    title: "Sửa điện tại nhà 24/7",
    h1: "Sửa điện tại nhà 24/7",
    metaDescription:
      "Sửa chập điện, nhảy aptomat, ổ cắm, đèn, quạt, bình nóng lạnh tại nhà. Nhận yêu cầu 24/7, báo giá trước khi làm.",
    intro:
      "Sự cố điện cần được xử lý sớm và an toàn. Gọi hoặc đặt lịch, thợ đến tận nhà kiểm tra và báo giá trước khi làm.",
    problems: [
      {
        title: "Chập điện, mất điện",
        description:
          "Tìm vị trí chập hoặc đứt dây khi cả nhà hay một khu vực bị mất điện.",
      },
      {
        title: "Aptomat nhảy liên tục",
        description:
          "Kiểm tra quá tải, chạm chập hoặc aptomat hỏng và thay mới khi cần.",
      },
      {
        title: "Ổ cắm, công tắc hỏng",
        description:
          "Sửa hoặc thay ổ cắm, công tắc bị lỏng, cháy xém hay không có điện.",
      },
      {
        title: "Đèn, quạt gặp sự cố",
        description:
          "Lắp mới hoặc sửa đèn trần, đèn LED, quạt trần không hoạt động hay chạy chập chờn.",
      },
      {
        title: "Bình nóng lạnh",
        description:
          "Lắp đặt, kiểm tra bình không nóng, bị rò điện hoặc làm nhảy aptomat.",
      },
      {
        title: "Rò điện",
        description:
          "Dò tìm chỗ rò điện ra tường, vỏ thiết bị hoặc đường dây cũ để khắc phục.",
      },
    ],
  },
  plumbing: {
    category: "plumbing",
    path: "/sua-nuoc",
    navLabel: "Sửa nước",
    title: "Sửa nước tại nhà 24/7",
    h1: "Sửa nước tại nhà 24/7",
    metaDescription:
      "Sửa rò rỉ vòi và đường ống, thông tắc bồn cầu, cống, sửa máy bơm tại nhà. Nhận yêu cầu 24/7, báo giá trước khi làm.",
    intro:
      "Rò rỉ hay tắc nghẽn để lâu dễ gây thấm dột và bất tiện. Gọi hoặc đặt lịch, thợ đến tận nhà kiểm tra và báo giá trước khi làm.",
    problems: [
      {
        title: "Rò rỉ vòi, đường ống",
        description:
          "Sửa hoặc thay vòi nước, khớp nối và đoạn ống bị rỉ nước, thấm tường.",
      },
      {
        title: "Tắc bồn cầu, cống",
        description:
          "Thông tắc bồn cầu, ống thoát sàn và đường cống thoát nước chậm hoặc trào ngược.",
      },
      {
        title: "Máy bơm nước hỏng",
        description:
          "Kiểm tra máy bơm không lên nước, kêu to hoặc tự bật tắt liên tục.",
      },
      {
        title: "Nước chảy yếu",
        description:
          "Tìm nguyên nhân áp lực nước yếu do tắc cặn, rò rỉ hoặc đường ống chưa hợp lý.",
      },
      {
        title: "Bồn chứa nước",
        description:
          "Vệ sinh bồn chứa, sửa van phao bị tràn hoặc không tự cấp nước.",
      },
      {
        title: "Lắp thiết bị vệ sinh",
        description:
          "Lắp lavabo, bồn rửa bát, sen tắm, bồn cầu và các phụ kiện đi kèm.",
      },
    ],
  },
};
