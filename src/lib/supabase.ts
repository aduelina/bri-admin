
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://xkuvnpwgflkbvycvfkii.supabase.co';

const supabaseKey = 'sb_publishable_s3upnvCWpBJPbvDc6NbDpQ_o4UZ-MfU';

export const supabase = createClient(
  supabaseUrl,
  supabaseKey
);

