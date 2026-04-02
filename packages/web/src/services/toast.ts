import type { MessageInstance } from "antd/es/message/interface";

export function showSuccessToast(message: MessageInstance, content: string) {
  message.success({
    content,
    className: "app-toast app-toast--success",
    duration: 2.5
  });
}

export function showErrorToast(message: MessageInstance, content: string) {
  message.error({
    content,
    className: "app-toast app-toast--error",
    duration: 2.5
  });
}
