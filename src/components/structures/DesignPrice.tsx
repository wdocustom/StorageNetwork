import {
  DESIGN_UNLOCK_LIST_PRICE,
  DESIGN_UNLOCK_PRICE,
  DESIGN_UNLOCK_SALE_ON,
} from "@/lib/structures/design-unlock";

/**
 * The shed/coop design price: "~~$39~~ $25" during a sale, "$39" otherwise.
 * `strikeClass` styles the struck-through list price.
 */
export function DesignPrice({ strikeClass = "opacity-60" }: { strikeClass?: string }) {
  if (!DESIGN_UNLOCK_SALE_ON) return <>{DESIGN_UNLOCK_PRICE}</>;
  return (
    <>
      <s className={`${strikeClass} decoration-2`} aria-label={`regularly ${DESIGN_UNLOCK_LIST_PRICE}`}>
        {DESIGN_UNLOCK_LIST_PRICE}
      </s>{" "}
      {DESIGN_UNLOCK_PRICE}
    </>
  );
}
