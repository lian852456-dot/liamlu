export const REVIEW_DATE = '2026-12-11';
export const REVIEWS = [
  ['酒泉', 4.0, 89, 'ChIJvSzWrmqpQjQRuKvhb3Bbw2g', '耐心解說、協助手機故障排除'],
  ['永吉', 3.9, 239, 'ChIJP2tFAb2rQjQRdJ1Nkl479IM', '有服務好評，也有招呼、等候與加值項目說明回饋'],
  ['復興南', 3.9, 299, 'ChIJi2ffwIerQjQR9Qn_R9HiUik', '有補換卡快速的好評，也有多次往返的回饋'],
  ['杭州南', 3.9, 150, 'ChIJC-tcNuapQjQRpsWkdFCci9s', '有耐心解說、英文服務好評，也有取號順序的回饋'],
  ['萬大', 4.3, 275, 'ChIJf-zjkYupQjQRsrtUss8lpSI', '有正面服務回饋，也有人希望增加臨櫃處理協助'],
  ['通化', 3.8, 417, 'ChIJj8y0Pc-rQjQRyckZfzPyIkc', '有親切解說好評，新辦門號等候時間也有回饋'],
  ['大稻埕', 4.0, 267, 'ChIJ2aLTubWpQjQRndPScnX3HSg', '有親切效率好評，也有等候和方案說明的回饋'],
  ['三創', 4.2, 445, 'ChIJs_GasD2pQjQRShAA6H_coUA', '有續約換機耐心好評，也有排隊與結帳等候回饋'],
  ['六張犁', 3.9, 94, 'ChIJ56gy_VmrQjQRNndZGRSPYng', '有解說清楚、處理快的好評，也有推案與互動感受回饋']
].map(([store, rating, count, placeId, themes]) => ({
  store, rating, count, themes,
  url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('台灣大哥大 台北' + store + '直營服務中心')}&query_place_id=${placeId}`
}));
