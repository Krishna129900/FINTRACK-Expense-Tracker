import { Capacitor } from "@capacitor/core";
import LandingPageContent from "./landing/LandingPageContent";
import MobileEntryFlow from "./landing/MobileEntryFlow";

export default function LandingPage() {
  if (Capacitor.isNativePlatform()) {
    return <MobileEntryFlow />;
  }
  return <LandingPageContent />;
}
