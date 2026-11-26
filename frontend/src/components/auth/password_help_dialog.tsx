import { Button } from "../common/button";
import { Modal } from "../common/modal";

const PASSWORD_RULES = ["Use at Least 8 Characters", "Include at Least One Letter and One Number", "Use No More Than 72 Characters", "Type the Same Password Again in the Next Field"];

/** the list of password rules, opened from the help icon of a password field. */
export function PasswordHelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal open title="Password Help" onClose={onClose} blur centered footer={<Button onClick={onClose}>Got It</Button>}>
      <ul className="help_list">
        {PASSWORD_RULES.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
    </Modal>
  );
}
