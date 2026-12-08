import * as React from "react";

import { cn } from "./utils";

type TextareaProps = React.ComponentProps<"textarea"> & {
  error?: string;
};

function Textarea({ className, error, onBlur, onChange, ...props }: TextareaProps) {
  const [errorDismissed, setErrorDismissed] = React.useState(false);
  React.useEffect(() => {
    setErrorDismissed(false);
  }, [error]);

  const ariaInvalid = props["aria-invalid"] === true || props["aria-invalid"] === "true";
  const showError = (Boolean(error) || ariaInvalid) && !errorDismissed;

  const handleChange = React.useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      if (error) setErrorDismissed(true);
      onChange?.(e);
    },
    [onChange, error],
  );

  const handleBlur = React.useCallback(
    (e: React.FocusEvent<HTMLTextAreaElement>) => {
      onBlur?.(e);
      const trimmed = e.target.value.trim();
      if (trimmed !== e.target.value) {
        e.target.value = trimmed;
        onChange?.({ ...e, target: e.target } as unknown as React.ChangeEvent<HTMLTextAreaElement>);
      }
    },
    [onBlur, onChange],
  );

  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "resize-none border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:bg-input/30 flex field-sizing-content min-h-16 w-full rounded-md border bg-input-background px-3 py-2 text-base transition-[color,box-shadow] outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        showError && "field-error-shake",
        className,
      )}
      {...props}
      aria-invalid={showError ? true : undefined}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
}

export { Textarea };
