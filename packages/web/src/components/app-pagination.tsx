import { Pagination, Space, type PaginationProps } from "antd";
import { useMemo } from "react";
import { useAppPreferences } from "../context/app-provider";

type Props = Omit<PaginationProps, "showTotal" | "showQuickJumper" | "itemRender"> & {
  className?: string;
};

const PAGE_SIZE_OPTIONS = [5, 10, 20].map(String);

export function AppPagination({ className, current = 1, pageSize = 10, total = 0, onChange, ...rest }: Props) {
  const { t } = useAppPreferences();
  const totalPages = useMemo(() => Math.max(1, Math.ceil(total / pageSize)), [pageSize, total]);

  return (
    <div className={`app-pagination ${className ?? ""}`.trim()}>
      <Space align="center" size="middle" wrap>
        <span className="app-pagination__summary">
          {t("paginationPageSummary")
            .replace("{current}", String(current))
            .replace("{total}", String(totalPages))}
        </span>
        <Pagination
          current={current}
          pageSize={pageSize}
          showSizeChanger
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          total={total}
          onChange={onChange}
          {...rest}
        />
      </Space>
    </div>
  );
}
