import React from 'react';
import { Button, Modal, Spinner } from '../../UIComponents';
import { firstName } from '../parts';
import { DeviceCircles } from './Controls';
import { VideoView } from './media';

interface LobbyProps {
  groupName: string;
  /** Whether meetings are set up on the server; null while asking. */
  available: boolean | null;
  connected: boolean;
  joining: boolean;
  devicesWaiting: boolean;
  names: string[];
  preview: MediaStreamTrack | null;
  mic: boolean;
  cam: boolean;
  onMic: () => void;
  onCam: () => void;
  onJoin: () => void;
  onClose: () => void;
}

const who = (names: string[]) => {
  if (!names.length) return 'No one is here yet. The group sees a Join button once you start';
  const more = names.length - 3;
  const said = [...names.slice(0, 3).map(firstName), ...(more > 0 ? [`${more} more`] : [])];
  return `${new Intl.ListFormat('en-GB').format(said)} ${names.length === 1 ? 'is' : 'are'} in the meeting`;
};

/** Before the meeting: check your camera and microphone, then join. */
export const Lobby: React.FC<LobbyProps> = ({ groupName, available, connected, joining, devicesWaiting, names, preview, mic, cam, onMic, onCam, onJoin, onClose }) => (
  <Modal
    wide
    title={`${groupName} meeting`}
    note={available === false ? undefined : who(names)}
    onClose={onClose}
    footer={available === false ? <Button onClick={onClose}>Back to chat</Button> : (
      <>
        <p className="mr-auto self-center text-muted">Up to 12 people. Headphones stop echo</p>
        <Button size="lg" onClick={onJoin} disabled={joining || !connected || available === null}>
          {joining ? 'Joining' : !connected ? 'Connecting' : names.length ? 'Join now' : 'Start meeting'}
        </Button>
      </>
    )}
  >
    {available === false ? (
      <p className="pb-2">Video meetings aren't set up on this site yet. Ask whoever runs it to turn them on</p>
    ) : (
      <div className="dark relative aspect-[4/3] overflow-hidden rounded-[28px] bg-ground text-ink sm:aspect-video">
        {cam && preview ? <VideoView track={preview} mirrored /> : (
          <div className="grid h-full place-items-center px-8 pb-16 text-center text-muted">
            {devicesWaiting ? 'Allow the camera and microphone in your browser (the icon in the address bar), then open the meeting again' : cam ? <Spinner className="h-7 w-7" /> : 'Your camera is off'}
          </div>
        )}
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-1.5 rounded-full bg-tube p-1.5"><DeviceCircles mic={mic} cam={cam} onMic={onMic} onCam={onCam} /></div>
      </div>
    )}
  </Modal>
);
