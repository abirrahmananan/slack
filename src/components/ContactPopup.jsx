const MESSENGER_URL = "https://www.facebook.com/messages/t/1210394392166282";
const WHATSAPP_URL = "https://wa.me/8801606470340";

const ContactPopup = () => (
  <div className="fixed bottom-6 right-5 z-[60] flex flex-col items-center gap-3">
    <a
      href={MESSENGER_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Message us on Messenger"
      className="group relative flex h-[4.5rem] w-[4.5rem] items-center justify-center rounded-full border border-white/80 bg-white/90 p-2 shadow-[0_8px_24px_rgba(0,0,0,0.2)] backdrop-blur transition hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0866FF]"
    >
      <span className="flex h-full w-full items-center justify-center rounded-[1.15rem] bg-[#0866FF] text-white shadow-inner">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor">
          <path d="M12 2C6.48 2 2 6.15 2 11.27c0 2.92 1.44 5.53 3.69 7.24V22l3.37-1.85c.93.26 1.91.39 2.94.39 5.52 0 10-4.15 10-9.27S17.52 2 12 2Zm1 12.48-2.55-2.72-4.97 2.72 5.47-5.8 2.62 2.72 4.9-2.72-5.47 5.8Z" />
        </svg>
      </span>
      <span className="pointer-events-none absolute right-full mr-3 whitespace-nowrap rounded-lg bg-gray-900 px-3 py-2 text-xs font-semibold text-white opacity-0 shadow-lg transition group-hover:opacity-100 group-focus-visible:opacity-100">
        Messenger
      </span>
    </a>
    <a
      href={WHATSAPP_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat on WhatsApp"
      className="group relative flex h-[4.5rem] w-[4.5rem] items-center justify-center rounded-full border border-white/80 bg-white/90 p-2 shadow-[0_8px_24px_rgba(0,0,0,0.2)] backdrop-blur transition hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#25D366]"
    >
      <span className="flex h-full w-full items-center justify-center rounded-[1.15rem] bg-[#25D366] text-white shadow-inner">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor">
          <path d="M20.52 3.48A11.86 11.86 0 0 0 12.08 0C5.5 0 .14 5.35.14 11.93c0 2.1.55 4.16 1.6 5.97L.04 24l6.25-1.64a11.9 11.9 0 0 0 5.79 1.48h.01c6.58 0 11.93-5.35 11.94-11.93a11.86 11.86 0 0 0-3.51-8.43ZM12.09 21.8h-.01a9.9 9.9 0 0 1-5.04-1.38l-.36-.21-3.71.97.99-3.62-.24-.37a9.85 9.85 0 0 1-1.51-5.26c0-5.45 4.43-9.88 9.89-9.88a9.8 9.8 0 0 1 6.99 2.9 9.8 9.8 0 0 1 2.89 6.99c0 5.45-4.43 9.88-9.89 9.88Zm5.42-7.4c-.3-.15-1.76-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.76-1.66-2.06-.18-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.38-.02-.53-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.49s1.07 2.89 1.22 3.09c.15.2 2.1 3.2 5.08 4.49.71.3 1.27.49 1.7.63.72.23 1.37.2 1.89.12.58-.09 1.76-.72 2.01-1.42.25-.7.25-1.3.18-1.43-.08-.12-.28-.2-.58-.35Z" />
        </svg>
      </span>
      <span className="pointer-events-none absolute right-full mr-3 whitespace-nowrap rounded-lg bg-gray-900 px-3 py-2 text-xs font-semibold text-white opacity-0 shadow-lg transition group-hover:opacity-100 group-focus-visible:opacity-100">
        WhatsApp
      </span>
    </a>
  </div>
);

export default ContactPopup;
