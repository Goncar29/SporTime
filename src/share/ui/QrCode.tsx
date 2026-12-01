import { useMemo } from "react";
import { useI18n } from "../../i18n/ui/I18nProvider";
import { qrMatrix } from "../domain/qrMatrix";
import styles from "./QrCode.module.css";

/** The light margin scanners need around the code, in modules. */
const QUIET_ZONE = 4;

interface QrCodeProps {
  /** What the code holds, also said to screen readers. */
  value: string;
}

/**
 * Drawn as inline SVG, dark on light whatever the theme, since scanners need that contrast.
 * Inline also keeps it within the site's image policy, which allows no data: images.
 */
export function QrCode({ value }: QrCodeProps) {
  const { t } = useI18n();
  const matrix = useMemo(() => qrMatrix(value), [value]);
  const size = matrix.length + QUIET_ZONE * 2;
  const path = matrix
    .flatMap((row, y) =>
      row.map((dark, x) => (dark ? `M${x + QUIET_ZONE} ${y + QUIET_ZONE}h1v1h-1z` : "")),
    )
    .join("");
  return (
    <svg
      className={styles.code}
      role="img"
      aria-label={t.qrCodeOf(value)}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
