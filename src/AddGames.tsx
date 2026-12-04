import { DialogButton } from "@decky/ui";
import { useState } from "react";
import { t } from "./i18n";
import { ImportFlow } from "./Import";
import { ReceiveSection } from "./Receive";

// Every way games come in, on a section of its own, the first: the rest of Armcade starts from it.
export function AddGamesPage() {
  // Receiving lives as long as its screen: going back to the other ways, or leaving, stops it.
  const [receiving, setReceiving] = useState(false);
  return (
    <>
      {receiving ? (
        <>
          <ReceiveSection />
          <DialogButton style={{ marginTop: "8px" }} onClick={() => setReceiving(false)}>
            {t("add.back")}
          </DialogButton>
        </>
      ) : (
        <ImportFlow onReceive={() => setReceiving(true)} />
      )}
    </>
  );
}
