-- Verify the expected clean v3 database snapshot.
DO $verify$
DECLARE
  actual_tables INTEGER;
BEGIN
  SELECT COUNT(*) INTO actual_tables
  FROM information_schema.tables
  WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
  IF actual_tables <> 18 THEN
    RAISE EXCEPTION 'Expected 18 public base tables, found %', actual_tables;
  END IF;

  IF (SELECT COUNT(*) FROM customers) <> 3 THEN RAISE EXCEPTION 'customers row count mismatch'; END IF;
  IF (SELECT COUNT(*) FROM plants) <> 6 THEN RAISE EXCEPTION 'plants row count mismatch'; END IF;
  IF (SELECT COUNT(*) FROM machines) <> 15 THEN RAISE EXCEPTION 'machines row count mismatch'; END IF;
  IF (SELECT COUNT(*) FROM contacts) <> 9 THEN RAISE EXCEPTION 'contacts row count mismatch'; END IF;
  IF (SELECT COUNT(*) FROM service_contracts) <> 22 THEN RAISE EXCEPTION 'service_contracts row count mismatch'; END IF;
  IF (SELECT COUNT(*) FROM tickets) <> 19 THEN RAISE EXCEPTION 'tickets row count mismatch'; END IF;
  IF (SELECT COUNT(*) FROM service_visits) <> 18 THEN RAISE EXCEPTION 'service_visits row count mismatch'; END IF;
  IF (SELECT COUNT(*) FROM spare_parts) <> 15 THEN RAISE EXCEPTION 'spare_parts row count mismatch'; END IF;
  IF (SELECT COUNT(*) FROM machine_part_compatibility) <> 15 THEN RAISE EXCEPTION 'machine_part_compatibility row count mismatch'; END IF;
  IF (SELECT COUNT(*) FROM service_locations) <> 3 THEN RAISE EXCEPTION 'service_locations row count mismatch'; END IF;
  IF (SELECT COUNT(*) FROM inventory) <> 45 THEN RAISE EXCEPTION 'inventory row count mismatch'; END IF;
  IF (SELECT COUNT(*) FROM parts_orders) <> 12 THEN RAISE EXCEPTION 'parts_orders row count mismatch'; END IF;
  IF (SELECT COUNT(*) FROM parts_order_items) <> 12 THEN RAISE EXCEPTION 'parts_order_items row count mismatch'; END IF;
  IF (SELECT COUNT(*) FROM support_interactions) <> 11 THEN RAISE EXCEPTION 'support_interactions row count mismatch'; END IF;

  IF (SELECT COUNT(*) FROM conversations) <> 0 THEN RAISE EXCEPTION 'conversations should be empty before app use'; END IF;
  IF (SELECT COUNT(*) FROM conversation_messages) <> 0 THEN RAISE EXCEPTION 'conversation_messages should be empty before app use'; END IF;
  IF (SELECT COUNT(*) FROM service_ticket_requests) <> 0 THEN RAISE EXCEPTION 'service_ticket_requests should be empty before app use'; END IF;
  IF (SELECT COUNT(*) FROM document_chunks) <> 0 THEN RAISE EXCEPTION 'document_chunks should be empty before ingestion'; END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') THEN
    RAISE EXCEPTION 'vector extension is missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pgcrypto') THEN
    RAISE EXCEPTION 'pgcrypto extension is missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM plants
    WHERE (city, state) NOT IN (
      ('Vadodara', 'Gujarat'), ('Haridwar', 'Uttarakhand'),
      ('Bhiwadi', 'Rajasthan'), ('Jaipur', 'Rajasthan'),
      ('Coimbatore', 'Tamil Nadu'), ('Hosur', 'Tamil Nadu')
    )
  ) THEN
    RAISE EXCEPTION 'One or more plant city/state values are not canonical';
  END IF;
  IF EXISTS (
    SELECT 1 FROM service_locations
    WHERE (city, state) NOT IN (
      ('Vadodara', 'Gujarat'), ('Jaipur', 'Rajasthan'), ('Coimbatore', 'Tamil Nadu')
    )
  ) THEN
    RAISE EXCEPTION 'One or more service location city/state values are not canonical';
  END IF;
END
$verify$;

SELECT 'customers' AS table_name, COUNT(*)::INTEGER AS rows FROM customers
UNION ALL SELECT 'plants', COUNT(*)::INTEGER FROM plants
UNION ALL SELECT 'machines', COUNT(*)::INTEGER FROM machines
UNION ALL SELECT 'contacts', COUNT(*)::INTEGER FROM contacts
UNION ALL SELECT 'service_contracts', COUNT(*)::INTEGER FROM service_contracts
UNION ALL SELECT 'tickets', COUNT(*)::INTEGER FROM tickets
UNION ALL SELECT 'service_visits', COUNT(*)::INTEGER FROM service_visits
UNION ALL SELECT 'spare_parts', COUNT(*)::INTEGER FROM spare_parts
UNION ALL SELECT 'machine_part_compatibility', COUNT(*)::INTEGER FROM machine_part_compatibility
UNION ALL SELECT 'service_locations', COUNT(*)::INTEGER FROM service_locations
UNION ALL SELECT 'inventory', COUNT(*)::INTEGER FROM inventory
UNION ALL SELECT 'parts_orders', COUNT(*)::INTEGER FROM parts_orders
UNION ALL SELECT 'parts_order_items', COUNT(*)::INTEGER FROM parts_order_items
UNION ALL SELECT 'support_interactions', COUNT(*)::INTEGER FROM support_interactions
UNION ALL SELECT 'service_ticket_requests', COUNT(*)::INTEGER FROM service_ticket_requests
UNION ALL SELECT 'conversations', COUNT(*)::INTEGER FROM conversations
UNION ALL SELECT 'conversation_messages', COUNT(*)::INTEGER FROM conversation_messages
UNION ALL SELECT 'document_chunks', COUNT(*)::INTEGER FROM document_chunks
ORDER BY table_name;
