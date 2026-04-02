import { Button, Card } from "antd";
import { useEffect, useState, type FormEvent } from "react";
import { MAX_BOARD_NAME_LENGTH } from "../config/limits";
import { useAppPreferences } from "../context/app-provider";

type Props = {
  disabled?: boolean;
  initialName?: string;
  loading?: boolean;
  mode?: "create" | "edit";
  onCancel?: () => void;
  onSubmit: (payload: { name: string }) => Promise<void> | void;
};

export function BoardForm({ disabled = false, initialName = "", loading = false, mode = "create", onCancel, onSubmit }: Props) {
  const { t } = useAppPreferences();
  const [name, setName] = useState(initialName);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setName(initialName);
  }, [initialName]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({ name: trimmedName });
      if (mode === "create") {
        setName("");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="surface-card board-form-card">
      <form className="board-form-grid" onSubmit={handleSubmit}>
        <label className="board-field">
          <span className="board-field-label">{t("boardName")}</span>
          <input
            aria-label={t("boardName")}
            className="board-field-input"
            disabled={disabled}
            maxLength={MAX_BOARD_NAME_LENGTH}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t("boardExampleWindow")}
            type="text"
            title={t("validationBoardNameMax")}
          />
        </label>
        <div>
          <Button
            className="board-form-submit"
            data-testid="board-form-submit"
            disabled={disabled}
            htmlType="submit"
            loading={loading || submitting}
            type="primary"
          >
            {mode === "create" ? t("boardCreate") : t("edit")}
          </Button>
          {onCancel ? (
            <Button className="ml-2" onClick={onCancel} type="default">
              {t("cancel")}
            </Button>
          ) : null}
        </div>
      </form>
    </Card>
  );
}
