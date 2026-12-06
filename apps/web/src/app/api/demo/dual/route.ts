import {connection} from 'next/server';
import {dualDemo} from '@/lib/data/demo-dual';
export async function GET(req:Request){await connection();return dualDemo(req);}
