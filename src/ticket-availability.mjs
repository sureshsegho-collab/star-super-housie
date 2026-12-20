export function getTicketAvailability(ticketLimit, soldNumbers) {
  const sold = new Set(soldNumbers.map(Number));
  return Array.from({ length: ticketLimit }, (_, index) => {
    const number = index + 1;
    return { number, sold: sold.has(number) };
  });
}
