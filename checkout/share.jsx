import React from "react";
import { Button, CopyButton, Stack, TextInput } from "@mantine/core";

export function Share({ value, label }) {
  return (
    <Stack gap="xs">
      <TextInput
        label={label}
        readOnly
        value={value}
        onFocus={(e) => e.target.select()}
      />
      <CopyButton value={value}>
        {({ copied, copy }) => (
          <Button variant="light" onClick={copy}>
            {copied ? "Copied" : "Copy " + label.toLowerCase()}
          </Button>
        )}
      </CopyButton>
    </Stack>
  );
}
