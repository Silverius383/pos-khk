import { redirect } from "next/navigation";

export default function RestockRedirect() {
  redirect("/products");
}
