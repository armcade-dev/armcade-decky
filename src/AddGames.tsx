import { DialogButton } from "@decky/ui";
import { useState } from "react";
import { SubPage } from "./common";
import { t } from "./i18n";
import { ImportFlow } from "./Import";
import { ReceiveSection } from "./Receive";
import { ReviewSection } from "./Review";

// Every way games come in, on a page of its own: the Games page is the library, and stays a list.
export function AddGamesPage() {
  // Receiving lives as long as its screen: going back to the other ways, or leaving, stops it.
  const [receiving, setReceiving] = useState(false);
  return (
    <SubPage title={t("add.title")}>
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
    </SubPage>
  );
}

// Upkeep, used now and then: off the Games page, opened from its menu or from the quick access panel.
export function ReviewPage() {
  return (
    <SubPage title={t("review.title")}>
      <ReviewSection />
    </SubPage>
  );
}
