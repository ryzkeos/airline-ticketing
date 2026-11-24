import { title_case } from "../../shared/utils/format_utils";
import { use_theme } from "../../state/theme_context";
import { IconButton } from "./button";
import { Icon } from "./icon";

export function ThemeToggle() {
  const { theme, toggle } = use_theme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <IconButton label={`Switch to ${title_case(next)} Theme`} onClick={toggle}>
      <Icon name={theme === "dark" ? "sun" : "moon"} />
    </IconButton>
  );
}
