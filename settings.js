// Your business details. Anything left as '' is simply not shown on the site.
window.SITE = {
  draft: false,      // true shows a sample gallery and lets you try the booking without an email.
  brand: 'dusk',     // 'dusk', 'wipe' or 'bead'
  logo: '',          // e.g. 'media/logo.svg'. Replaces the proposed logo.
  phone: '',         // e.g. '0400 000 000'
  email: '',         // <<< BOOKINGS GO HERE: put your email address between the quotes to connect the booking window
  instagram: '',     // handle without the @
  area: '',          // e.g. 'Mobile across Melbourne' or a workshop address
  hours: '',         // e.g. 'Mon to Sat, 8am to 5pm'
  formEndpoint: '',  // optional form service URL. When set, the form posts there instead of opening email.
  prices: {          // e.g. 'From $180'. Shown in the Services panel and on the booking cards. Blank shows "Book it".
    'Wash': '',
    'Polish': '',
    'Ceramic': '',
  },
  gallery: [         // your own before and after photos, taken from the same spot
    // { before: 'media/golf-before.jpg', after: 'media/golf-after.jpg', label: 'VW Golf, full detail' },
  ],
};
