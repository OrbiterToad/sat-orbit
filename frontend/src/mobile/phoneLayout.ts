/** When the phone layout applies: narrow windows, and very low ones such as a phone on its side. Keep in step with the media queries in the stylesheets. */
export const phoneQuery = '(max-width: 879px), (max-height: 500px)'

export const isPhoneLayout = () => window.matchMedia(phoneQuery).matches
