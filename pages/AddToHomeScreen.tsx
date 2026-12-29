import React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/app/PageHeader";

const Step: React.FC<{ number: number; title: string; children: React.ReactNode }> = ({ number, title, children }) => (
  <li className="flex gap-3">
    <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground tabular-nums">
      {number}
    </span>
    <div className="pt-0.5">
      <p className="font-medium">{title}</p>
      <p className="mt-0.5 leading-relaxed text-muted-foreground">{children}</p>
    </div>
  </li>
);

const Guide: React.FC<{ title: string; note: React.ReactNode; video: { label: string; url: string }; result: React.ReactNode; children: React.ReactNode }> = ({ title, note, video, result, children }) => (
  <Card>
    <CardHeader>
      <CardTitle role="heading" aria-level={2}>{title}</CardTitle>
      <CardDescription>{note}</CardDescription>
    </CardHeader>
    <CardContent className="flex flex-col gap-5">
      <ol className="flex flex-col gap-4">{children}</ol>
      <p className="border-t pt-4 leading-relaxed text-muted-foreground">{result}</p>
      <div>
        <Button asChild variant="outline">
          <a href={video.url} target="_blank" rel="noopener noreferrer">
            {video.label} <ArrowUpRight aria-hidden /><span className="sr-only">(opens in a new tab)</span>
          </a>
        </Button>
      </div>
    </CardContent>
  </Card>
);

const AddToHomeScreen: React.FC = () => {
  const navigate = useNavigate();
  const handleBack = () => {
    if (window.history.state?.idx > 0) {
      navigate(-1);
    } else {
      navigate('/tutorials', { replace: true });
    }
  };
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <PageHeader
        title="Add to home screen"
        description={<>Open VistaQ from any browser at <strong className="font-medium text-foreground">app.vistaq.co</strong>. Once it is on your home screen, it opens instantly like a native app, with no App Store required.</>}
        back={{ label: "Back", onClick: handleBack }}
      />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Guide
          title="iPhone and iPad"
          note="You must use Safari. Chrome and Firefox do not support the 'Add to Home Screen' option on iOS."
          video={{ label: "Watch it on iPhone", url: "https://www.youtube.com/watch?v=OaFHtFC_jls" }}
          result="VistaQ will now appear on your home screen and open fullscreen, without the Safari browser bar, just like a native app."
        >
          <Step number={1} title="Open Safari">
            Tap the Safari icon on your iPhone or iPad to launch the browser.
          </Step>
          <Step number={2} title="Go to app.vistaq.co">
            Tap the address bar at the top and type app.vistaq.co, then tap Go on your keyboard. Wait for the page to fully load.
          </Step>
          <Step number={3} title="Tap the Share button">
            Tap the Share icon at the bottom of the screen. It looks like a square with an arrow pointing upward (<Share className="inline size-4 align-text-bottom" aria-hidden />).
          </Step>
          <Step number={4} title="Select 'Add to Home Screen'">
            Scroll down in the Share menu and tap 'Add to Home Screen'. If you don't see it, tap 'Edit Actions' at the bottom and add it first.
          </Step>
          <Step number={5} title="Name it 'VistaQ' and tap Add">
            A preview will appear. Make sure the name says VistaQ, then tap 'Add' in the top-right corner to confirm.
          </Step>
        </Guide>

        <Guide
          title="Android"
          note="These steps use Google Chrome, which is recommended. Samsung Internet and Firefox also work, with slightly different menu labels."
          video={{ label: "Watch it on Android", url: "https://www.youtube.com/watch?v=ImfF5l_bBzw" }}
          result="On some Android devices, Chrome may show an automatic 'Install App' banner at the bottom of the screen when you visit VistaQ. You can tap that directly instead."
        >
          <Step number={1} title="Open Chrome">
            Tap the Google Chrome icon to open the browser on your Android device.
          </Step>
          <Step number={2} title="Go to app.vistaq.co">
            Tap the address bar and type app.vistaq.co, then tap Go. Wait for the page to fully load.
          </Step>
          <Step number={3} title="Tap the 3-dot menu (⋮)">
            Tap the three vertical dots in the top-right corner of Chrome to open the browser options menu.
          </Step>
          <Step number={4} title="Tap 'Add to Home screen'">
            Look for 'Add to Home screen' or 'Install App' in the dropdown menu and tap it. A dialog will appear with the app icon and name.
          </Step>
          <Step number={5} title="Name it 'VistaQ' and confirm">
            Confirm the name as VistaQ and tap 'Add' or 'Install'. The icon will appear on your home screen automatically.
          </Step>
        </Guide>
      </div>
    </div>
  );
};

export default AddToHomeScreen;
