import type { BookingForm } from "./types";

export type BookingEditorProps = {
	form: BookingForm;
	open: boolean;
	editingId: string | null;
	username: string;
	saving: boolean;
	onChange: (form: BookingForm) => void;
	onClose: () => void;
	onSave: () => void;
	onClosed: () => void;
};
